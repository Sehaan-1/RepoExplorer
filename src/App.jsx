import { Routes, Route, useLocation } from 'react-router-dom'
import { lazy, Suspense, useEffect } from 'react'
import { AppProvider } from './context/AppContext'
import { ThemeProvider } from './context/ThemeContext'
import Navbar from './components/Navbar'
import RateLimitBanner from './components/RateLimitBanner'
import HomePage from './pages/HomePage'
import SettingsPage from './pages/SettingsPage'
import Footer from './components/layout/Footer'
import RequireAnalysis from './components/RequireAnalysis'
import NotFoundPage from './pages/NotFoundPage'
import {
  OverviewSkeleton,
  RepositorySkeleton,
  ContributorSkeleton,
  NetworkSkeleton,
  AnalyticsSkeleton,
  GovernanceSkeleton,
} from './components/RepoExplorerSkeletons'

const OverviewPage = lazy(() => import('./pages/OverviewPage'))
const RepositoriesPage = lazy(() => import('./pages/RepositoriesPage'))
const ContributorsPage = lazy(() => import('./pages/ContributorsPage'))
const ContributorProfilePage = lazy(() => import('./pages/ContributorProfilePage'))
const NetworkPage = lazy(() => import('./pages/NetworkPage'))
const AnalyticsPage = lazy(() => import('./pages/AnalyticsPage'))
const GovernancePage = lazy(() => import('./pages/GovernancePage'))
const ComponentsPage = lazy(() => import('./pages/ComponentsPage'))

function Layout({ children }) {
  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <Navbar />
      <RateLimitBanner />
      <main style={{ flex: 1 }}>{children}</main>
      <Footer />
    </div>
  )
}

function ScrollToTop() {
  const { pathname, search } = useLocation()

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname, search])

  return null
}

function AppContent() {
  return (
    <Layout>
      <ScrollToTop />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route
          path="/overview"
          element={
            <RequireAnalysis>
              <Suspense fallback={<OverviewSkeleton />}>
                <OverviewPage />
              </Suspense>
            </RequireAnalysis>
          }
        />
        <Route
          path="/repositories"
          element={
            <RequireAnalysis>
              <Suspense fallback={<RepositorySkeleton />}>
                <RepositoriesPage />
              </Suspense>
            </RequireAnalysis>
          }
        />
        <Route
          path="/contributors"
          element={
            <RequireAnalysis>
              <Suspense fallback={<ContributorSkeleton />}>
                <ContributorsPage />
              </Suspense>
            </RequireAnalysis>
          }
        />
        <Route
          path="/contributors/:username"
          element={
            <RequireAnalysis>
              <Suspense fallback={<ContributorSkeleton />}>
                <ContributorProfilePage />
              </Suspense>
            </RequireAnalysis>
          }
        />
        <Route
          path="/network"
          element={
            <RequireAnalysis>
              <Suspense fallback={<NetworkSkeleton />}>
                <NetworkPage />
              </Suspense>
            </RequireAnalysis>
          }
        />
        <Route
          path="/analytics"
          element={
            <RequireAnalysis>
              <Suspense fallback={<AnalyticsSkeleton />}>
                <AnalyticsPage />
              </Suspense>
            </RequireAnalysis>
          }
        />
        <Route
          path="/governance"
          element={
            <RequireAnalysis>
              <Suspense fallback={<GovernanceSkeleton />}>
                <GovernancePage />
              </Suspense>
            </RequireAnalysis>
          }
        />
        <Route path="/settings" element={<SettingsPage />} />
        <Route
          path="/components"
          element={
            <Suspense fallback={<OverviewSkeleton />}>
              <ComponentsPage />
            </Suspense>
          }
        />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Layout>
  )
}

export default function App() {
  return (
    <ThemeProvider>
      <AppProvider>
        <AppContent />
      </AppProvider>
    </ThemeProvider>
  )
}
