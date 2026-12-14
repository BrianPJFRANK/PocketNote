package app.pocketnote;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private Insets latestBars;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        ViewCompat.setOnApplyWindowInsetsListener(getWindow().getDecorView(), (view, windowInsets) -> {
            applySafeArea(windowInsets.getInsets(WindowInsetsCompat.Type.systemBars()));
            return windowInsets;
        });
        ViewCompat.requestApplyInsets(getWindow().getDecorView());
        getWindow().getDecorView().postDelayed(this::replaySafeArea, 400);
    }

    @Override
    public void onResume() {
        super.onResume();
        ViewCompat.requestApplyInsets(getWindow().getDecorView());
        getWindow().getDecorView().postDelayed(this::replaySafeArea, 300);
    }

    private void replaySafeArea() {
        if (latestBars != null) applySafeArea(latestBars);
    }

    private void applySafeArea(Insets bars) {
        latestBars = bars;
        if (getBridge() == null || getBridge().getWebView() == null) return;
        float density = getResources().getDisplayMetrics().density;
        int top = Math.round(bars.top / density);
        int bottom = Math.round(bars.bottom / density);
        String js = "document.documentElement.style.setProperty('--sat','" + top + "px');"
                + "document.documentElement.style.setProperty('--sab','" + bottom + "px');";
        getBridge().getWebView().post(() -> getBridge().getWebView().evaluateJavascript(js, null));
    }
}
