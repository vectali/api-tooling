using System;
using System.IO;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Extensions.DependencyInjection;
using Vectali.Client.Api;
using Vectali.Client.Client;
using Vectali.Client.Extensions;
using Vectali.Client.Model;

namespace Vectali.Client;

/// <summary>Vectali API with safe defaults and in-memory downloads. Dispose after use.</summary>
public sealed class VectaliClient : IDisposable
{
    private readonly ServiceProvider _provider;
    private readonly IDefaultApi _api;
    /// <summary>Create a client with bearer authentication, no cookies and disabled redirects.</summary>
    public VectaliClient(string apiKey, string baseUrl = "https://api.vectali.com", TimeSpan? timeout = null)
    {
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddApi(options => {
            options.AddTokens(new BearerToken(apiKey));
            options.AddApiHttpClients(c => { c.BaseAddress = new Uri(baseUrl); c.Timeout = timeout ?? TimeSpan.FromSeconds(260); },
                b => b.ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false }));
        });
        _provider = services.BuildServiceProvider();
        _api = _provider.GetRequiredService<IDefaultApi>();
    }
    /// <summary>Check public service health without sending bearer authentication.</summary>
    public async Task<Health200Response> HealthAsync(CancellationToken cancellationToken = default)
    {
        var response = await _api.HealthAsync(cancellationToken).ConfigureAwait(false);
        EnsureSuccess(response); return response.Ok()!;
    }
    /// <summary>Read the current account allowance.</summary>
    public async Task<BillingSummary> GetAllowanceAsync(CancellationToken cancellationToken = default)
    {
        var response = await _api.GetAllowanceAsync(cancellationToken).ConfigureAwait(false);
        EnsureSuccess(response); return response.Ok()!;
    }
    /// <summary>Convert a filesystem path, inferring its filename.</summary>
    public async Task<Conversion> ConvertAsync(string path, string? idempotencyKey = null, CancellationToken cancellationToken = default)
    {
        using var stream = File.OpenRead(path);
        return await ConvertAsync(stream, Path.GetFileName(path), idempotencyKey: idempotencyKey, cancellationToken: cancellationToken).ConfigureAwait(false);
    }
    /// <summary>Convert image bytes with an optional retry key.</summary>
    public async Task<Conversion> ConvertAsync(byte[] image, string filename = "image.png", string contentType = "application/octet-stream", string? idempotencyKey = null, CancellationToken cancellationToken = default)
    {
        using var stream = new MemoryStream(image, false);
        return await ConvertAsync(stream, filename, contentType, idempotencyKey, cancellationToken).ConfigureAwait(false);
    }
    /// <summary>The caller retains ownership of the supplied stream.</summary>
    public async Task<Conversion> ConvertAsync(Stream image, string filename = "image.png", string contentType = "application/octet-stream", string? idempotencyKey = null, CancellationToken cancellationToken = default)
    {
        // Generated multipart disposal closes its stream. Give it an owned copy.
        using var owned = new MemoryStream();
        await image.CopyToAsync(owned, cancellationToken).ConfigureAwait(false); owned.Position = 0;
        var response = await _api.ConvertImageAsync(new FileParameter(owned, filename, contentType), idempotencyKey ?? Guid.NewGuid().ToString(), cancellationToken).ConfigureAwait(false);
        EnsureSuccess(response); return response.Ok()!;
    }
    /// <summary>Download vector bytes in memory and release the internal stream.</summary>
    public async Task<byte[]> DownloadAsync(Guid conversionId, string format = "svg", CancellationToken cancellationToken = default)
    {
        var response = await _api.GetVectorAsync(conversionId, format, cancellationToken).ConfigureAwait(false);
        using var stream = response.ContentStream;
        EnsureSuccess(response);
        if (stream == null) throw new IOException("Empty vector response");
        using var memory = new MemoryStream();
        await stream.CopyToAsync(memory, cancellationToken).ConfigureAwait(false); return memory.ToArray();
    }
    /// <summary>Alias for DownloadAsync.</summary>
    public Task<byte[]> GetVectorAsync(Guid conversionId, string format = "svg", CancellationToken cancellationToken = default) => DownloadAsync(conversionId, format, cancellationToken);
    private static void EnsureSuccess(IApiResponse response)
    {
        if (!response.IsSuccessStatusCode) throw new VectaliException(response);
    }
    /// <summary>Release transport resources owned by this client.</summary>
    public void Dispose() => _provider.Dispose();
}

/// <summary>HTTP failure with response headers and the original response body.</summary>
public sealed class VectaliException : ApiException
{
    /// <summary>Response headers, including request ID and Retry-After.</summary>
    public HttpResponseHeaders Headers { get; }
    internal VectaliException(IApiResponse response) : base(null, response.StatusCode, response.RawContent) { Headers = response.Headers; }
}
