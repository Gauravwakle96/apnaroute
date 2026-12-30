import { MotionConfig } from 'motion/react'
import { useEffect } from 'react'
import { BrowserRouter, Route, Routes, useLocation } from 'react-router'

import { AiCopilot } from './components/AiCopilot'
import { Footer } from './components/Footer'
import { Nav } from './components/Nav'
import { ToastProvider } from './components/Toast'
import { StoreProvider } from './lib/store'
import { Accessibility } from './pages/Accessibility'
import { Admin } from './pages/Admin'
import { DataPage } from './pages/DataPage'
import { Feedback } from './pages/Feedback'
import { NotFound } from './pages/NotFound'
import { Planner } from './pages/Planner'
import { Saved } from './pages/Saved'

function ScrollToTop() {
  const { pathname, hash } = useLocation()
  useEffect(() => {
    if (hash) {
      const el = document.getElementById(hash.slice(1))
      if (el) return void setTimeout(() => el.scrollIntoView(), 200)
    }
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior })
  }, [pathname, hash])
  return null
}

export function App() {
  return (
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <StoreProvider>
          <ToastProvider>
            <ScrollToTop />
            <a href="#main" className="sr-only z-[100] rounded-full bg-pine px-5 py-3 text-white focus:not-sr-only focus:fixed focus:top-3 focus:left-3">
              Skip to content
            </a>
            <div className="flex min-h-svh flex-col">
              <Nav />
              <main id="main" className="flex-1">
                <Routes>
                  <Route path="/" element={<Planner />} />
                  <Route path="/saved" element={<Saved />} />
                  <Route path="/feedback" element={<Feedback />} />
                  <Route path="/admin" element={<Admin />} />
                  <Route path="/data" element={<DataPage />} />
                  <Route path="/accessibility" element={<Accessibility />} />
                  <Route path="*" element={<NotFound />} />
                </Routes>
              </main>
              <Footer />
              <AiCopilot />
            </div>
          </ToastProvider>
        </StoreProvider>
      </BrowserRouter>
    </MotionConfig>
  )
}
