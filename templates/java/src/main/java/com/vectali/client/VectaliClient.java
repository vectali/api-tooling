package com.vectali.client;

import com.vectali.client.models.BillingSummary;
import com.vectali.client.models.Conversion;
import com.vectali.client.models.GetVectorFormat;
import com.vectali.client.models.Health;
import com.vectali.client.requests.ConvertImageRequest;
import com.vectali.client.requests.GetVectorRequest;
import java.io.IOException;
import java.io.InputStream;
import java.net.http.HttpClient;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.Map;
import java.util.UUID;

/** Safe defaults around the generated client. Streams supplied by callers stay open. */
public final class VectaliClient {
    private final Client api;

    public VectaliClient(String apiKey) {
        this(apiKey, "https://api.vectali.com");
    }

    public VectaliClient(String apiKey, String baseUrl) {
        this(apiKey, baseUrl, Duration.ofSeconds(260));
    }

    public VectaliClient(String apiKey, String baseUrl, Duration timeout) {
        api = new Client(ClientOptions.builder()
            .baseUrl(baseUrl)
            .timeout(timeout)
            .httpClient(HttpClient.newBuilder().connectTimeout(timeout).build())
            .bearerToken(apiKey)
            .defaultHeaders(Map.of("User-Agent", "vectali-java/" + Version.SDK))
            .build());
    }

    public Health health() throws IOException {
        return send(api::health);
    }

    public BillingSummary getAllowance() throws IOException {
        return send(api::getAllowance);
    }

    public Conversion convert(Path image) throws IOException {
        return convert(image, null);
    }

    public Conversion convert(Path image, String idempotencyKey) throws IOException {
        try (InputStream stream = Files.newInputStream(image)) {
            return convert(stream, image.getFileName().toString(), idempotencyKey);
        }
    }

    public Conversion convert(byte[] image) throws IOException {
        return convert(image, "image.png", null);
    }

    public Conversion convert(byte[] image, String filename, String idempotencyKey) throws IOException {
        var request = ConvertImageRequest.builder()
            .image(FileUpload.ofBytes(image, filename, "application/octet-stream"))
            .idempotencyKey(idempotencyKey == null ? UUID.randomUUID().toString() : idempotencyKey)
            .build();
        return send(() -> api.convertImage(request));
    }

    public Conversion convert(InputStream image) throws IOException {
        return convert(image, "image.png", null);
    }

    public Conversion convert(InputStream image, String filename, String idempotencyKey) throws IOException {
        return convert(image.readAllBytes(), filename, idempotencyKey);
    }

    public byte[] download(UUID conversionId, String format) throws IOException {
        var request = GetVectorRequest.builder()
            .conversionId(conversionId)
            .format(GetVectorFormat.of(format))
            .build();
        return send(() -> api.getVector(request)).body();
    }

    public byte[] getVector(UUID conversionId, String format) throws IOException {
        return download(conversionId, format);
    }

    public Conversion convertImage(Path image) throws IOException {
        return convert(image);
    }

    private static <T> T send(Request<T> request) throws IOException {
        try {
            return request.send();
        } catch (InterruptedException error) {
            Thread.currentThread().interrupt();
            throw new IOException("Vectali request interrupted", error);
        }
    }

    @FunctionalInterface
    private interface Request<T> {
        T send() throws IOException, InterruptedException;
    }
}
