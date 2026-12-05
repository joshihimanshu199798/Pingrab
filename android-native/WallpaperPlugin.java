package com.himanshu.pingrab;

import android.app.WallpaperManager;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.Build;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.IOException;

@CapacitorPlugin(name = "PinGrabWallpaper")
public class WallpaperPlugin extends Plugin {

    @PluginMethod
    public void setWallpaper(final PluginCall call) {
        final String rawBase64 = call.getString("base64");
        final String target = call.getString("target", "both");

        if (rawBase64 == null || rawBase64.trim().isEmpty()) {
            call.reject("Missing base64 image payload");
            return;
        }

        final Context context = getContext();
        if (context == null) {
            call.reject("Android context unavailable");
            return;
        }

        new Thread(() -> {
            Bitmap bitmap = null;
            try {
                String cleanBase64 = rawBase64.trim();
                int commaIdx = cleanBase64.indexOf(',');
                if (commaIdx != -1) {
                    cleanBase64 = cleanBase64.substring(commaIdx + 1);
                }

                byte[] decodedBytes = Base64.decode(cleanBase64, Base64.DEFAULT);
                bitmap = BitmapFactory.decodeByteArray(decodedBytes, 0, decodedBytes.length);

                if (bitmap == null) {
                    call.reject("Failed to decode wallpaper bitmap");
                    return;
                }

                WallpaperManager wallpaperManager = WallpaperManager.getInstance(context);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                    int flags;
                    if ("home".equalsIgnoreCase(target)) {
                        flags = WallpaperManager.FLAG_SYSTEM;
                    } else if ("lock".equalsIgnoreCase(target)) {
                        flags = WallpaperManager.FLAG_LOCK;
                    } else {
                        flags = WallpaperManager.FLAG_SYSTEM | WallpaperManager.FLAG_LOCK;
                    }
                    wallpaperManager.setBitmap(bitmap, null, true, flags);
                } else {
                    wallpaperManager.setBitmap(bitmap);
                }

                JSObject result = new JSObject();
                result.put("success", true);
                call.resolve(result);
            } catch (IOException | IllegalArgumentException | SecurityException e) {
                call.reject("Failed to apply wallpaper: " + e.getMessage(), e);
            } finally {
                if (bitmap != null && !bitmap.isRecycled()) {
                    bitmap.recycle();
                }
            }
        }).start();
    }
}
