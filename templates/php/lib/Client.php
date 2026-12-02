<?php
namespace Vectali;

use GuzzleHttp\Client as HttpClient;
use Vectali\Api\DefaultApi;
use Vectali\Model\Conversion;
use Vectali\Model\BillingSummary;
use Vectali\Model\Health200Response;

/** Safe defaults around the generated request builders. No automatic retries. */
final class Client
{
    private DefaultApi $api;
    private HttpClient $http;

    public function __construct(string $apiKey = '', string $baseUrl = 'https://api.vectali.com', float $timeout = 260)
    {
        $this->http = new HttpClient(['timeout' => $timeout, 'allow_redirects' => false, 'cookies' => false]);
        $config = (new Configuration())->setHost($baseUrl)->setAccessToken($apiKey);
        $this->api = new DefaultApi($this->http, $config);
    }
    public function health(): Health200Response { return $this->api->health(); }
    public function getAllowance(): BillingSummary { return $this->api->getAllowance(); }

    /** @param string|resource|\SplFileObject $image Bytes, a path, or a borrowed binary stream. */
    public function convert($image, ?string $filename = null, ?string $idempotencyKey = null): Conversion
    {
        $key = $idempotencyKey ?? self::uuid();
        if ($image instanceof \SplFileObject) return $this->api->convertImage($image, $key);
        if (is_string($image) && strlen($image) < 4096 && !str_contains($image, "\0") && is_file($image)) {
            if ($filename === null) return $this->api->convertImage(new \SplFileObject($image, 'rb'), $key);
            $image = file_get_contents($image);
        }
        if (is_resource($image)) $image = stream_get_contents($image);
        if (!is_string($image)) throw new \InvalidArgumentException('Supply image bytes, a path or a binary stream');
        $directory = sys_get_temp_dir() . '/vectali-upload-' . bin2hex(random_bytes(16));
        if (!mkdir($directory, 0700)) throw new \RuntimeException('Cannot create upload directory');
        $name = basename($filename ?? 'image.png');
        if (in_array($name, ['', '.', '..'], true)) { rmdir($directory); throw new \InvalidArgumentException('Invalid filename'); }
        $path = $directory . '/' . $name;
        $file = null;
        try {
            if (file_put_contents($path, $image) === false) throw new \RuntimeException('Cannot write upload');
            $file = new \SplFileObject($path, 'rb');
            return $this->api->convertImage($file, $key);
        } finally {
            $file = null;
            if (is_file($path)) unlink($path);
            rmdir($directory);
        }
    }
    public function convertImage($image, ?string $filename = null, ?string $idempotencyKey = null): Conversion { return $this->convert($image, $filename, $idempotencyKey); }

    public function download(string $conversionId, string $format = 'svg'): string
    {
        // Use the generated request and its auth/validation, keeping the response in memory.
        // The generated file deserializer would allocate a temporary file before returning.
        $response = $this->http->send($this->api->getVectorRequest($conversionId, $format), ['http_errors' => false]);
        try {
            $bytes = (string) $response->getBody();
            if ($response->getStatusCode() >= 300) throw new ApiException('Vector download failed', $response->getStatusCode(), $response->getHeaders(), $bytes);
            return $bytes;
        } finally { $response->getBody()->close(); }
    }
    public function getVector(string $conversionId, string $format = 'svg'): string { return $this->download($conversionId, $format); }
    private static function uuid(): string
    {
        $bytes = random_bytes(16);
        $bytes[6] = chr((ord($bytes[6]) & 15) | 64); $bytes[8] = chr((ord($bytes[8]) & 63) | 128);
        $hex = bin2hex($bytes);
        return substr($hex,0,8).'-'.substr($hex,8,4).'-'.substr($hex,12,4).'-'.substr($hex,16,4).'-'.substr($hex,20);
    }
}
