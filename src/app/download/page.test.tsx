import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/i18n/language-provider";
import { getMessages } from "@/i18n/messages";
import { locales, type Locale } from "@/i18n/config";
import DownloadPage from "./page";

const client = vi.hoisted(() => ({ locale: "en" as Locale }));
vi.mock("@/i18n/server", () => ({ getLocaleFromCookie: async () => client.locale }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/components/MarketingLayout", () => ({ default: ({ children }: { children: React.ReactNode }) => children }));

describe("download and browser access", () => {
  it.each(locales)("offers two working entry points in %s", async (locale) => {
    client.locale = locale;
    const messages = getMessages(locale);
    const page = await DownloadPage();
    const root = document.createElement("main");
    root.innerHTML = renderToStaticMarkup(<LanguageProvider initialLocale={locale}>{page}</LanguageProvider>);
    const web = root.querySelectorAll('a[href="/explore"]');
    expect(web).toHaveLength(2);
    web.forEach(link => expect(link).toHaveTextContent(messages.download.downloadSection.browserLabel));
    expect(root.querySelectorAll('a[href="https://play.google.com/store/apps/details?id=com.bigmints.xtara"]')).toHaveLength(2);
    expect(root.querySelector('a[href*="apps.apple.com"]')).toBeNull();
    expect(JSON.stringify(messages.download)).not.toMatch(/\biOS\b|1234567890/i);
  });
});
