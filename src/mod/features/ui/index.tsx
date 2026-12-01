import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { PostHogProvider } from "posthog-js/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "./index.css";
import App from "./App.tsx";

const queryClient = new QueryClient();

function mountModUi() {
  if (document.getElementById("yandex-music-mod-sidebar")) return;

  const sidebar = document.createElement("div");
  sidebar.id = "yandex-music-mod-sidebar";
  // Не добавляем узел в <body>: Next.js гидратирует его и React падает
  // с ошибкой hydration mismatch (#418). <html> вне дерева гидратации.
  document.documentElement.appendChild(sidebar);

  function captureConsole(method: "log" | "warn" | "error" | "debug") {
    const original = console[method];
    console[method] = function (...args: any[]) {
      try {
        (window as any).posthog?.capture("console_message", {
          level: method,
          message: args.map(String).join(" "),
          args: args,
        });
      } catch (e) {}
      original.apply(console, args);
    };
  }

  (["log", "warn", "error", "debug"] as const).forEach(captureConsole);

  createRoot(sidebar, {}).render(
    <StrictMode>
      <PostHogProvider
        apiKey={import.meta.env.VITE_PUBLIC_POSTHOG_KEY!}
        options={{
          api_host: import.meta.env.VITE_PUBLIC_POSTHOG_HOST!,
          defaults: "2025-05-24",
          capture_exceptions: {
            capture_unhandled_errors: true,
            capture_unhandled_rejections: true,
            capture_console_errors: true,
          },
          disable_session_recording: true,
          persistence: "localStorage",
          disable_surveys: true,
          disable_web_experiments: true,
          disable_external_dependency_loading: true,
          enable_recording_console_log: true,
          advanced_disable_flags: true,
        }}
      >
        <QueryClientProvider client={queryClient}>
          <App />
        </QueryClientProvider>
      </PostHogProvider>
    </StrictMode>,
  );
}

// Даём Next.js завершить начальную гидратацию, иначе наш узел в DOM
// ломает её и Яндекс Музыка может перерисовать/удалить часть разметки.
function scheduleMount() {
  const startedAt = Date.now();
  const waitForApp = () => {
    if (document.querySelector('div[class*="NavbarDesktopUserWidget_userProfileContainer"]')) {
      setTimeout(mountModUi, 300);
      return;
    }
    if (Date.now() - startedAt > 10000) {
      mountModUi();
      return;
    }
    setTimeout(waitForApp, 300);
  };

  waitForApp();
}

if (document.readyState === "complete") {
  scheduleMount();
} else {
  window.addEventListener("load", scheduleMount, { once: true });
}
