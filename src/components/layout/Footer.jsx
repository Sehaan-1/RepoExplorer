import { Link } from "react-router-dom";
import { FaGithub } from "react-icons/fa6";
import Logo from "../../assets/repo-explorer-logo.svg?react";

const REPO_URL = "https://github.com/Sehaan-1/RepoExplorer";

const footerLinks = [
  {
    label: "Documentation",
    href: `${REPO_URL}#readme`,
    isExternal: true,
  },
  {
    label: "Repository",
    href: REPO_URL,
    isExternal: true,
  },
  {
    label: "Issues",
    href: `${REPO_URL}/issues`,
    isExternal: true,
  },
  {
    label: "API Status",
    href: "/settings",
  },
];

export default function Footer() {
  return (
    <footer
      className="site-footer"
      style={{ borderTop: "1px solid var(--border)" }}
    >
      <div className="site-footer-inner flex w-full flex-col gap-8 px-4 py-8 md:px-6 lg:flex-row lg:items-center lg:justify-around">
        <div className="site-footer-brand flex items-center gap-8 justify-center">
          <img
            src={`${import.meta.env.BASE_URL}repo-explorer-logo.svg`}
            alt="RepoExplorer"
            className="h-14 w-auto rounded-lg"
          />

          <div className="site-footer-divider site-footer-brand-divider h-20 w-px" style={{ background: "var(--border)" }} />

          <div className="site-footer-description max-w-sm">
            <p
              className="mt-2 text-sm leading-5"
              style={{ color: "var(--text2)" }}
            >
              RepoExplorer is an open-source, browser-based dashboard for
              analyzing GitHub organizations, repositories, contributor
              networks, and governance health.
            </p>
          </div>
        </div>

        <div className="site-footer-links flex flex-col lg:flex-row lg:gap-8 items-center">
          <div className="site-footer-divider h-25 w-px rotate-90 lg:rotate-180" style={{ background: "var(--border)" }} />

          <div className="site-footer-links-column flex flex-col gap-6">
            <nav
              aria-label="Footer Navigation"
              className="site-footer-nav flex flex-wrap items-center gap-x-6 gap-y-3 justify-center"
            >
              {footerLinks.map((item) =>
                item.isExternal ? (
                  <a
                    key={item.label}
                    href={item.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      color: "var(--text2)",
                      transition: "color 0.2s ease",
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.color = "var(--accent)";
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.color = "var(--text2)";
                    }}
                  >
                    {item.label}
                  </a>
                ) : (
                  <Link
                    key={item.label}
                    to={item.href}
                    style={{
                      color: "var(--text2)",
                      transition: "color 0.2s ease",
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.color = "var(--accent)";
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.color = "var(--text2)";
                    }}
                  >
                    {item.label}
                  </Link>
                )
              )}
            </nav>

            <div className="site-footer-socials flex items-center gap-6 justify-center">
              <a
                href={REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Visit RepoExplorer on GitHub"
                className="site-footer-social-link"
                style={{
                  color: "var(--text2)",
                  transition: "color 0.2s ease",
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.color = "var(--accent)";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.color = "var(--text2)";
                }}
              >
                <FaGithub size={18} />
              </a>
            </div>
          </div>
        </div>

        <div className="site-footer-meta-section flex flex-col lg:flex-row lg:gap-8 items-center">
          <div className="site-footer-divider h-25 w-px rotate-90 lg:rotate-180" style={{ background: "var(--border)" }} />

          <div className="site-footer-meta flex flex-col gap-2 items-center text-center lg:items-end lg:text-right">
            <p className="flex items-center justify-center lg:justify-end gap-2 text-xs tracking-[0.2em]">
              <span>© {new Date().getFullYear()}</span>
              <Link to="/" aria-label="Go to home page">
                <Logo className="h-8 w-auto cursor-pointer" />
              </Link>
            </p>

            <p className="text-xs uppercase tracking-[0.2em]" style={{ color: "var(--text3)", fontFamily: "var(--font-mono)" }}>
              Built for open source communities
            </p>

            <p className="text-sm font-normal">
              <a
                href={REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="RepoExplorer GitHub repository"
                className="font-semibold"
              >
                Sehaan-1 / RepoExplorer
              </a>
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
}
