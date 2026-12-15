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
        return convert(image, idempotencyKey, new ConvertOptions());
    }

    public Conversion convert(Path image, String idempotencyKey, ConvertOptions options) throws IOException {
        try (InputStream stream = Files.newInputStream(image)) {
            return convert(stream, image.getFileName().toString(), idempotencyKey, options);
        }
    }

    public Conversion convert(byte[] image) throws IOException {
        return convert(image, "image.png", null);
    }

    public Conversion convert(byte[] image, String filename, String idempotencyKey) throws IOException {
        return convert(image, filename, idempotencyKey, new ConvertOptions());
    }

    public Conversion convert(byte[] image, String filename, String idempotencyKey, ConvertOptions options) throws IOException {
        var builder = ConvertImageRequest.builder()
            .image(FileUpload.ofBytes(image, filename, "application/octet-stream"))
            .idempotencyKey(idempotencyKey == null ? UUID.randomUUID().toString() : idempotencyKey);
        if (options.removeBackground != null) builder.removeBackground(com.vectali.client.models.ConvertImageRemoveBackground.of(options.removeBackground));
        if (options.removeCheckerboard != null) builder.removeCheckerboard(com.vectali.client.models.ConvertImageRemoveCheckerboard.of(options.removeCheckerboard.toString()));
        if (options.enhance != null) builder.enhance(com.vectali.client.models.ConvertImageEnhance.of(options.enhance));
        if (options.palette != null) builder.palette(options.palette);
        if (options.geometricSnap != null) builder.geometricSnap(com.vectali.client.models.ConvertImageGeometricSnap.of(options.geometricSnap));
        if (options.geometrySnap != null) builder.geometrySnap(com.vectali.client.models.ConvertImageGeometrySnap.of(options.geometrySnap));
        if (options.store != null) builder.store(com.vectali.client.models.ConvertImageStore.of(options.store.toString()));
        var request = builder.build();
        return send(() -> api.convertImage(request));
    }

    public Conversion convert(InputStream image) throws IOException {
        return convert(image, "image.png", null);
    }

    public Conversion convert(InputStream image, String filename, String idempotencyKey) throws IOException {
        return convert(image, filename, idempotencyKey, new ConvertOptions());
    }

    public Conversion convert(InputStream image, String filename, String idempotencyKey, ConvertOptions options) throws IOException {
        return convert(image.readAllBytes(), filename, idempotencyKey, options);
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
