using System;
using Microsoft.Extensions.DependencyInjection;

namespace Vectali.Client.Extensions;

/// <summary>Dependency injection registration for the Vectali facade.</summary>
public static class VectaliServiceCollectionExtensions
{
    /// <summary>Register the facade. The container owns and disposes the client.</summary>
    public static IServiceCollection AddVectali(this IServiceCollection services, string apiKey, string baseUrl = "https://api.vectali.com", TimeSpan? timeout = null)
    {
        services.AddSingleton(_ => new VectaliClient(apiKey, baseUrl, timeout));
        return services;
    }
}
