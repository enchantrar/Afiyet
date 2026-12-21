package com.afiyet.app;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * The colour behind the clock and the gesture bar follows the theme chosen in the app, which can
 * differ from the theme of the phone. SystemBars paints that strip from android:windowBackground
 * each time its style is set and after a rotation, so changing the theme value is enough.
 * js/app.js calls this first and SystemBars.setStyle after it.
 */
@CapacitorPlugin(name = "AppBars")
public class AppBars extends Plugin {

    @PluginMethod
    public void set(PluginCall call) {
        boolean dark = Boolean.TRUE.equals(call.getBoolean("dark", false));
        getActivity().runOnUiThread(() -> {
            getActivity().getTheme().applyStyle(dark ? R.style.BarsDark : R.style.BarsLight, true);
            call.resolve();
        });
    }
}
