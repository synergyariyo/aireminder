package com.synergysolutions.aireminder;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.content.ContextCompat;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Web bridge for the Live mode background service.
 * The web app calls LiveMode.start() when live mode listens,
 * and LiveMode.stop() when live mode ends.
 */
@CapacitorPlugin(name = "LiveMode")
public class LiveModePlugin extends Plugin {

    @PluginMethod
    public void start(PluginCall call) {
        boolean hasMic = ContextCompat.checkSelfPermission(getContext(), Manifest.permission.RECORD_AUDIO)
                == PackageManager.PERMISSION_GRANTED;
        if (!hasMic) {
            call.reject("The microphone permission is not granted yet.");
            return;
        }
        try {
            Intent intent = new Intent(getContext(), LiveModeService.class);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                getContext().startForegroundService(intent);
            } else {
                getContext().startService(intent);
            }
            call.resolve();
        } catch (Exception e) {
            call.reject(e.getMessage());
        }
    }

    @PluginMethod
    public void stop(PluginCall call) {
        try {
            getContext().stopService(new Intent(getContext(), LiveModeService.class));
        } catch (Exception e) {
            // The service was not running.
        }
        call.resolve();
    }
}
