<?php

declare(strict_types=1);

namespace OCA\Hex\Controller;

use OCA\Hex\Service\PreviewService;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\DataResponse;
use OCP\Files\NotPermittedException;
use OCP\IRequest;
use OCP\Lock\LockedException;
use Psr\Log\LoggerInterface;

class ContentController extends Controller {
	public function __construct(
		string $appName,
		IRequest $request,
		private PreviewService $previewService,
		private LoggerInterface $logger,
	) {
		parent::__construct($appName, $request);
	}

	/**
	 * @NoAdminRequired
	 * @NoCSRFRequired
	 */
	public function get(int $fileId, string $mode = 'auto', int $offset = 0): DataResponse {
		return $this->respond(fn (): array => $this->previewService->buildPreview($fileId, $mode, $offset));
	}

	/**
	 * @NoAdminRequired
	 */
	public function save(int $fileId, string $content = '', string $etag = ''): DataResponse {
		return $this->respond(fn (): array => $this->previewService->saveText($fileId, $content, $etag));
	}

	/**
	 * @NoAdminRequired
	 */
	public function saveBytes(int $fileId, array $edits = [], string $etag = ''): DataResponse {
		return $this->respond(fn (): array => $this->previewService->saveBytes($fileId, $edits, $etag));
	}

	private function respond(callable $action): DataResponse {
		try {
			return new DataResponse($action());
		} catch (\InvalidArgumentException $e) {
			return new DataResponse(['message' => $e->getMessage()], Http::STATUS_BAD_REQUEST);
		} catch (\DomainException $e) {
			return new DataResponse(['message' => $e->getMessage()], Http::STATUS_CONFLICT);
		} catch (LockedException) {
			return new DataResponse(['message' => 'The file is in use. Try again in a moment'], Http::STATUS_LOCKED);
		} catch (NotPermittedException) {
			return new DataResponse(['message' => 'You do not have permission to do that'], Http::STATUS_FORBIDDEN);
		} catch (\RuntimeException $e) {
			return new DataResponse(['message' => $e->getMessage()], Http::STATUS_NOT_FOUND);
		} catch (\Throwable $e) {
			$this->logger->error('Hex editor request failed', ['exception' => $e]);
			return new DataResponse(['message' => 'The server could not process this file'], Http::STATUS_INTERNAL_SERVER_ERROR);
		}
	}
}
