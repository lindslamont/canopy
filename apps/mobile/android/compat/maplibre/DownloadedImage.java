package org.maplibre.reactnative.utils;

import android.graphics.Bitmap;
import java.util.Objects;

/** Java class equivalent of MapLibre's record for older Android build tools. */
public final class DownloadedImage {
    private final String name;
    private final Bitmap bitmap;
    private final ImageEntry info;

    public DownloadedImage(String name, Bitmap bitmap, ImageEntry info) {
        this.name = name;
        this.bitmap = bitmap;
        this.info = info;
    }

    public String name() { return name; }
    public Bitmap bitmap() { return bitmap; }
    public ImageEntry info() { return info; }

    @Override public boolean equals(Object other) {
        if (!(other instanceof DownloadedImage image)) return false;
        return Objects.equals(name, image.name) && Objects.equals(bitmap, image.bitmap)
            && Objects.equals(info, image.info);
    }

    @Override public int hashCode() { return Objects.hash(name, bitmap, info); }

    @Override public String toString() {
        return "DownloadedImage[name=" + name + ", bitmap=" + bitmap + ", info=" + info + "]";
    }
}
