import { useRef } from "react";
import { Icon } from "../lib/icons";
import { PageHeader } from "../components/PageHeader";
import { usePageMotion } from "../lib/motion";
import { useToast } from "../lib/toast";
import { useI18n } from "../lib/i18n";

export default function SupportPage() {
  const toast = useToast();
  const { t } = useI18n();
  const donateLink = new URL("/donate", window.location.origin).toString();
  const pageRef = useRef<HTMLDivElement>(null);
  usePageMotion(pageRef, "support");

  return (
    <div ref={pageRef} className="app-page max-w-6xl mx-auto space-y-5">
      <PageHeader icon="heart" title={t("supportTitle")} description={t("supportIntro")} />
      <div className="card max-w-3xl w-full mx-auto p-6 md:p-10 text-center">
        <p className="text-sm md:text-base text-muted leading-relaxed max-w-xl mx-auto">
{t("supportNoObligation")}<br />{t("thankYou")}
        </p>

        <div className="mt-6 inline-block rounded-2xl border p-4" style={{ borderColor: "var(--line)", background: "#fff" }}>
          <div className="w-56 h-56 mx-auto bg-white">
            <img
              src="/qris.svg"
              alt="QRIS donation code"
              width="342"
              height="345"
              className="block w-full h-full object-contain"
              loading="lazy"
            />
          </div>
          <div className="mt-3 flex items-center justify-center gap-2 text-xs text-muted">
            <span className="chip">QRIS</span>
            <span>{t("scanQris")}</span>
          </div>
        </div>

        <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-2">
          <button
            className="btn btn-secondary"
            onClick={() => {
              navigator.clipboard?.writeText(donateLink);
              toast.push(t("donationCopied"));
            }}
          >
            <Icon name="link" /> {t("copyDonation")}
          </button>
          <a className="btn btn-primary" href={donateLink} target="_blank" rel="noopener noreferrer">
            <Icon name="up-right-from-square" /> {t("openDonation")}
          </a>
        </div>

        <div className="mt-8 text-[12px] text-muted max-w-lg mx-auto leading-relaxed">
{t("contributionLine")}
        </div>
      </div>
    </div>
  );
}
