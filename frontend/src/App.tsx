import { useEffect, useState } from "react";
import {
  Link,
  Navigate,
  NavLink,
  Outlet,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
} from "react-router-dom";
import { AccountPage } from "./account/AccountPage";
import { ImportPage } from "./account/ImportPage";
import { RecipeEditPage } from "./account/RecipeEditPage";
import { RecipeSubmitForm } from "./account/RecipeSubmitForm";
import { CategoryManager } from "./backoffice/CategoryManager";
import { FailedImportsManager } from "./backoffice/FailedImportsManager";
import { IngredientRefreshPanel } from "./backoffice/IngredientRefreshPanel";
import { ImportManager } from "./backoffice/ImportManager";
import { LoginForm } from "./backoffice/LoginForm";
import { RecipeManager } from "./backoffice/RecipeManager";
import { SettingsManager } from "./backoffice/SettingsManager";
import { UsersManager } from "./backoffice/UsersManager";
import { SignupForm } from "./auth/SignupForm";
import { ForgotPasswordPage } from "./auth/ForgotPasswordPage";
import { ResetPasswordPage } from "./auth/ResetPasswordPage";
import { VerifyEmailPage } from "./auth/VerifyEmailPage";
import { useAuth } from "./auth/AuthContext";
import { ContactPage } from "./contact/ContactPage";
import { LandingPage } from "./frontoffice/LandingPage";
import { PublicRecipeDetail } from "./frontoffice/PublicRecipeDetail";
import { RecipeBrowser } from "./frontoffice/RecipeBrowser";
import { RecipeDetail } from "./frontoffice/RecipeDetail";
import { isLanguage, type Language } from "./i18n/config";
import { useLanguage } from "./i18n/LanguageContext";
import { TermsPage } from "./legal/TermsPage";
import { PrivacyPage } from "./legal/PrivacyPage";
import { SharePage } from "./sharing/SharePage";
import { clearPendingShareToken, getPendingShareToken } from "./sharing/pendingShare";
import { secondaryButton } from "./ui/buttonStyles";

function navLinkClasses({ isActive }: { isActive: boolean }): string {
  return isActive ? "font-medium text-terracotta" : "text-ink/70 hover:text-ink";
}

// Matches the language-prefixed subtree's own paths (/{lang}, /{lang}/recipes,
// /{lang}/recipes/{idSlug}) so the switcher can navigate within it instead of just changing
// context state — capturing group 2 lets a detail page swap language by id (always valid; no
// need to know the target language's slug up front, see PublicRecipeDetail's canonicalizing
// redirect).
const PREFIXED_ROUTE_RE = /^\/([a-z]{2,3})(?:\/recipes\/(\d+)(?:-[^/]*)?)?(?:\/|$)/;

function LanguageSwitcher() {
  const { language, setLanguage, supportedLanguages } = useLanguage();
  const location = useLocation();
  const navigate = useNavigate();

  const handleSelect = (code: Language) => {
    const match = location.pathname.match(PREFIXED_ROUTE_RE);
    if (match && isLanguage(match[1])) {
      const recipeId = match[2];
      navigate(
        recipeId ? `/${code}/recipes/${recipeId}` : location.pathname.replace(`/${match[1]}`, `/${code}`)
      );
      return;
    }
    setLanguage(code);
  };

  return (
    <div className="flex gap-1" role="group" aria-label="Language">
      {supportedLanguages.map((code) => (
        <button
          key={code}
          type="button"
          onClick={() => handleSelect(code)}
          aria-pressed={language === code}
          className={
            "rounded-md px-2 py-1 text-xs font-semibold uppercase transition-colors " +
            (language === code
              ? "bg-terracotta text-white"
              : "text-ink/60 hover:bg-olive-light")
          }
        >
          {code}
        </button>
      ))}
    </div>
  );
}

function RecipesPage() {
  const { t } = useLanguage();
  return (
    <div className="space-y-10">
      <CategoryManager />
      <section
        aria-labelledby="recipes-heading"
        className="rounded-lg bg-cream-card p-5 ring-1 ring-black/5"
      >
        <h2 id="recipes-heading" className="font-serif text-2xl font-semibold text-ink">
          {t.recipeManager.heading}
        </h2>
        <ImportManager />
        <RecipeManager />
      </section>
    </div>
  );
}

function SettingsPage() {
  return (
    <div className="space-y-10">
      <SettingsManager />
      <IngredientRefreshPanel />
    </div>
  );
}

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { isAuthenticated } = useAuth();
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function BackofficeLayout() {
  const { isAuthenticated, user } = useAuth();
  const { t } = useLanguage();

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }
  if (!user?.is_admin) {
    return (
      <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
        {t.backoffice.accessDenied}
      </p>
    );
  }

  return (
    <div className="space-y-6">
      <nav className="flex gap-4 border-b border-olive-light pb-3 text-sm" aria-label="Backoffice">
        <NavLink to="/backoffice" end className={navLinkClasses}>
          {t.nav.backofficeRecipes}
        </NavLink>
        <NavLink to="/backoffice/failed-imports" className={navLinkClasses}>
          {t.nav.backofficeFailedImports}
        </NavLink>
        {user.is_super_admin && (
          <>
            <NavLink to="/backoffice/users" className={navLinkClasses}>
              {t.nav.backofficeUsers}
            </NavLink>
            <NavLink to="/backoffice/settings" className={navLinkClasses}>
              {t.nav.backofficeSettings}
            </NavLink>
          </>
        )}
      </nav>
      <Outlet />
    </div>
  );
}

function RequireSuperAdmin({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { t } = useLanguage();
  if (!user?.is_super_admin) {
    return (
      <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
        {t.backoffice.accessDenied}
      </p>
    );
  }
  return <>{children}</>;
}

function HomeRoute() {
  const { isAuthenticated } = useAuth();
  return isAuthenticated ? <RecipeBrowser /> : <LandingPage />;
}

// Replaces the plain `<Navigate to="/" replace />` the /login and /signup routes render once
// authenticated — completes the return trip for someone who opened a /share/:token link while
// logged out (that page stashes its token, see sharing/pendingShare.ts, before sending them here
// to sign up/log in). Deliberately a route-level replacement rather than a separate ancestor
// effect: an earlier version used an App()-level effect for this, but effect-ordering between it
// and this same route's own <Navigate to="/"> raced — whichever fired last inside the same commit
// won, and "/" wins more often than not. Owning the redirect target at the one place that
// actually decides it removes the race entirely. A no-op read (pendingShareToken is null) for
// every other login/signup, so this behaves exactly like the plain redirect it replaces.
function PostAuthRedirect() {
  const navigate = useNavigate();
  // Computed once, from a lazy initializer, rather than re-read inside the effect below: in
  // StrictMode (dev), React runs this component's effect twice (mount -> cleanup -> mount) to
  // surface exactly this class of bug — an effect that reads-then-clears external state isn't
  // idempotent, so its second invocation would see the token already gone (cleared by the
  // first) and silently redirect to "/" instead, undoing the first navigation. The lazy
  // initializer itself is pure (a plain read, no clearing), so calling it twice is harmless and
  // both invocations agree on the same target.
  const [target] = useState(() => {
    const token = getPendingShareToken();
    return token ? `/share/${token}` : "/";
  });
  useEffect(() => {
    clearPendingShareToken();
    navigate(target, { replace: true });
  }, [target, navigate]);
  return null;
}

// Parent of the public, language-prefixed subtree (/{lang}, /{lang}/recipes,
// /{lang}/recipes/{idSlug}) — these are additive canonical/SEO entry points alongside the
// original unprefixed routes (still used for internal nav), not a replacement for them; see
// RecipeDetail's canonical tag. Syncs the URL's language into LanguageContext so the rest of the
// UI (nav, translations) matches whichever language the visitor actually landed on.
function LanguageRouteSync() {
  const { lang } = useParams<{ lang: string }>();
  const { language, setLanguage } = useLanguage();

  useEffect(() => {
    if (lang && isLanguage(lang) && lang !== language) {
      setLanguage(lang);
    }
  }, [lang, language, setLanguage]);

  if (!lang || !isLanguage(lang)) {
    return <Navigate to="/" replace />;
  }

  return <Outlet />;
}

export function App() {
  const { t, language } = useLanguage();
  const { isAuthenticated, user, logout } = useAuth();

  return (
    <div className="flex min-h-screen flex-col bg-cream text-ink">
      <header className="border-b border-olive-light bg-cream-card print:hidden">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-y-2 px-4 py-4 sm:px-6">
          {/* Points at the language-prefixed home path (not bare "/") so the site's own internal
              link graph agrees with LandingPage's declared canonical — every page links here, so
              this is the single biggest internal-linking signal on the whole site. Google was
              seen picking "/" over the declared "/{lang}" canonical for exactly this reason (GSC:
              "Duplicate, Google chose different canonical than user" on /ro). */}
          <Link to={`/${language}`} className="font-serif text-2xl font-semibold text-ink">
            {t.brand}
          </Link>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <nav className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              <NavLink to={`/${language}/recipes`} className={navLinkClasses}>
                {t.nav.recipes}
              </NavLink>
              <NavLink to="/contact" className={navLinkClasses}>
                {t.nav.contact}
              </NavLink>
              {user?.is_admin && (
                <NavLink to="/backoffice" className={navLinkClasses}>
                  {t.nav.backoffice}
                </NavLink>
              )}
              {isAuthenticated ? (
                <>
                  <NavLink to="/import" className={navLinkClasses}>
                    {t.nav.import}
                  </NavLink>
                  <NavLink to="/account" className={navLinkClasses}>
                    {t.nav.account}
                  </NavLink>
                  <button type="button" onClick={logout} className={secondaryButton}>
                    {t.nav.logout}
                  </button>
                </>
              ) : (
                <>
                  <NavLink to="/login" className={navLinkClasses}>
                    {t.nav.login}
                  </NavLink>
                  <NavLink to="/signup" className={navLinkClasses}>
                    {t.nav.signup}
                  </NavLink>
                </>
              )}
            </nav>
            <LanguageSwitcher />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full min-w-0 max-w-5xl flex-1 px-4 py-6 sm:px-6 print:max-w-none print:p-0">
        <Routes>
          <Route path="/" element={<HomeRoute />} />
          <Route path="/recipes" element={<RecipeBrowser />} />
          <Route path="/recipes/:id" element={<RecipeDetail />} />
          <Route path="/:lang" element={<LanguageRouteSync />}>
            <Route index element={<HomeRoute />} />
            <Route path="recipes" element={<RecipeBrowser />} />
            <Route path="recipes/:idSlug" element={<PublicRecipeDetail />} />
          </Route>
          <Route path="/login" element={isAuthenticated ? <PostAuthRedirect /> : <LoginForm />} />
          <Route path="/signup" element={isAuthenticated ? <PostAuthRedirect /> : <SignupForm />} />
          <Route
            path="/forgot-password"
            element={isAuthenticated ? <Navigate to="/" replace /> : <ForgotPasswordPage />}
          />
          <Route
            path="/reset-password"
            element={isAuthenticated ? <Navigate to="/" replace /> : <ResetPasswordPage />}
          />
          <Route path="/verify-email" element={<VerifyEmailPage />} />
          {/* Top-level, not under /:lang — a private utility link, not an indexable content
              page (see SharePage's noindex). Reachable whether authenticated or not; the page
              itself gates on the fetched share status/auth state. */}
          <Route path="/share/:token" element={<SharePage />} />
          <Route path="/terms" element={<TermsPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route
            path="/account"
            element={
              <RequireAuth>
                <AccountPage />
              </RequireAuth>
            }
          />
          <Route
            path="/import"
            element={
              <RequireAuth>
                <ImportPage />
              </RequireAuth>
            }
          />
          <Route
            path="/submit-recipe"
            element={
              <RequireAuth>
                <RecipeSubmitForm />
              </RequireAuth>
            }
          />
          <Route
            path="/recipes/:id/edit"
            element={
              <RequireAuth>
                <RecipeEditPage />
              </RequireAuth>
            }
          />
          <Route path="/backoffice" element={<BackofficeLayout />}>
            <Route index element={<RecipesPage />} />
            <Route path="failed-imports" element={<FailedImportsManager />} />
            <Route
              path="users"
              element={
                <RequireSuperAdmin>
                  <UsersManager />
                </RequireSuperAdmin>
              }
            />
            <Route
              path="settings"
              element={
                <RequireSuperAdmin>
                  <SettingsPage />
                </RequireSuperAdmin>
              }
            />
          </Route>
        </Routes>
      </main>

      <footer className="border-t border-olive-light bg-cream-card py-4 text-center text-xs text-ink/50 print:hidden">
        <Link to="/terms" className="hover:text-ink hover:underline">
          {t.terms.navLink}
        </Link>
        <span className="mx-2">·</span>
        <Link to="/privacy" className="hover:text-ink hover:underline">
          {t.privacy.navLink}
        </Link>
        <span className="mx-2">·</span>
        <a
          href="https://github.com/danionescu0/cookbook"
          target="_blank"
          rel="noopener noreferrer"
          className="hover:text-ink hover:underline"
        >
          {t.footer.githubLink}
        </a>
      </footer>
    </div>
  );
}
