<?php

declare(strict_types=1);

namespace Vectali;

use Vectali\Models\BillingSummary;
use Vectali\Models\Conversion;
use Vectali\Models\ConvertImageBody;
use Vectali\Models\GetVectorFormat;
use Vectali\Models\HealthResponse200;
use Vectali\Requests\ConvertImageRequest;
use Vectali\Requests\GetVectorRequest;

/** Safe defaults around the generated client. Borrowed streams stay open. */
final class Client
{
    private ForgeClient $api;

    public function __construct(string $apiKey = '', string $baseUrl = 'https://api.vectali.com', float $timeout = 260)
    {
        $this->api = new ForgeClient(new ClientOptions(
            baseUrl: $baseUrl,
            timeout: $timeout,
            defaultHeaders: ['User-Agent' => 'vectali-php/' . Version::SDK],
            credentials: $apiKey === '' ? [] : ['ApiKey' => $apiKey],
        ));
    }

    public function health(): HealthResponse200
    {
        return $this->api->health();
    }

    public function getAllowance(): BillingSummary
    {
        return $this->api->getAllowance();
    }

    /** @param string|resource|\SplFileObject $image Bytes, a path, or a borrowed binary stream. */
    public function convert($image, ?string $filename = null, ?string $idempotencyKey = null): Conversion
    {
        if (is_string($image) && strlen($image) < 4096 && !str_contains($image, "\0") && is_file($image)) {
            $image = new \SplFileObject($image, 'rb');
        }
        if ($image instanceof \SplFileObject) {
            $filename ??= $image->getFilename();
            $image = $image->fread(max(1, $image->getSize() - $image->ftell()));
        }
        if (is_resource($image)) {
            $uri = stream_get_meta_data($image)['uri'] ?? '';
            if ($filename === null && is_file($uri)) {
                $filename = basename($uri);
            }
            $upload = Upload::fromStream($image, $filename ?? 'image.png');
        } elseif (is_string($image)) {
            $upload = new Upload($image, $filename ?? 'image.png');
        } else {
            throw new \InvalidArgumentException('Supply image bytes, a path or a binary stream');
        }

        return $this->api->convertImage(new ConvertImageRequest(
            body: new ConvertImageBody($upload),
            idempotencyKey: $idempotencyKey ?? bin2hex(random_bytes(16)),
        ));
    }

    public function convertImage($image, ?string $filename = null, ?string $idempotencyKey = null): Conversion
    {
        return $this->convert($image, $filename, $idempotencyKey);
    }

    public function download(string $conversionId, string $format = 'svg'): string
    {
        return $this->api->getVector(new GetVectorRequest($conversionId, GetVectorFormat::from($format)))->body;
    }

    public function getVector(string $conversionId, string $format = 'svg'): string
    {
        return $this->download($conversionId, $format);
    }
}
