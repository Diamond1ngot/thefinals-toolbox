package com.thefinals.toolbox;

import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.RoundedCorner;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.WebView;

import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.BridgeActivity;

/**
 * Edge-to-edge host activity.
 * - Fills the entire display (including status bar, camera cutout, curved corners & gesture bar)
 *   with THE FINALS red (#E8112D) so there is never a black bar at the top or bottom.
 * - Applies systemBars + displayCutout + IME + rounded-corner safe insets to the content host so
 *   no page edges or buttons are clipped on new flagship / narrow / curved phones.
 */
public class MainActivity extends BridgeActivity {

    private static final int TF_RED = 0xFFE8112D;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        Window window = getWindow();
        WindowCompat.setDecorFitsSystemWindows(window, false);

        window.clearFlags(
                WindowManager.LayoutParams.FLAG_TRANSLUCENT_STATUS
                        | WindowManager.LayoutParams.FLAG_TRANSLUCENT_NAVIGATION);
        window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
        window.setStatusBarColor(Color.TRANSPARENT);
        window.setNavigationBarColor(Color.TRANSPARENT);
        window.getDecorView().setBackgroundColor(TF_RED);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            WindowManager.LayoutParams lp = window.getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS;
            window.setAttributes(lp);
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = window.getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            window.setAttributes(lp);
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.setStatusBarContrastEnforced(false);
            window.setNavigationBarContrastEnforced(false);
        }

        // White status-bar & navigation-bar icons on the red background
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, window.getDecorView());
        if (controller != null) {
            controller.setAppearanceLightStatusBars(false);
            controller.setAppearanceLightNavigationBars(false);
        }

        // Prevent OEM default system font zoom (110%-130%) from overflowing mobile card edges
        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView webView = getBridge().getWebView();
            webView.setBackgroundColor(TF_RED);
            webView.getSettings().setTextZoom(100);
        }

        View content = findViewById(android.R.id.content);
        content.setBackgroundColor(TF_RED);
        ViewCompat.setOnApplyWindowInsetsListener(content, (v, windowInsets) -> {
            Insets bars = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars()
                            | WindowInsetsCompat.Type.displayCutout()
                            | WindowInsetsCompat.Type.ime());

            int bottomPad = bars.bottom;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                WindowInsets raw = windowInsets.toWindowInsets();
                if (raw != null) {
                    RoundedCorner bl = raw.getRoundedCorner(RoundedCorner.POSITION_BOTTOM_LEFT);
                    RoundedCorner br = raw.getRoundedCorner(RoundedCorner.POSITION_BOTTOM_RIGHT);
                    int radius = Math.max(bl != null ? bl.getRadius() : 0, br != null ? br.getRadius() : 0);
                    int safeCorner = Math.round(radius * 0.35f);
                    if (bottomPad < safeCorner) {
                        bottomPad = safeCorner;
                    }
                }
            }

            v.setPadding(bars.left, bars.top, bars.right, bottomPad);
            return WindowInsetsCompat.CONSUMED;
        });
        ViewCompat.requestApplyInsets(content);
    }
}
