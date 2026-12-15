package com.vectali.client;

/** Optional image processing and storage settings. Omitted values use API defaults. */
public final class ConvertOptions {
    String removeBackground;
    public ConvertOptions removeBackground(String value) { this.removeBackground = value; return this; }
    Boolean removeCheckerboard;
    public ConvertOptions removeCheckerboard(Boolean value) { this.removeCheckerboard = value; return this; }
    String enhance;
    public ConvertOptions enhance(String value) { this.enhance = value; return this; }
    String palette;
    public ConvertOptions palette(String value) { this.palette = value; return this; }
    String geometricSnap;
    public ConvertOptions geometricSnap(String value) { this.geometricSnap = value; return this; }
    String geometrySnap;
    public ConvertOptions geometrySnap(String value) { this.geometrySnap = value; return this; }
    Boolean store;
    public ConvertOptions store(Boolean value) { this.store = value; return this; }
}
