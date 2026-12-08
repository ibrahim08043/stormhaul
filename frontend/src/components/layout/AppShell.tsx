import { Outlet, useLocation } from 'react-router-dom'
import { motion, useReducedMotion } from 'framer-motion'
import { NavRail, MobileNav } from './NavRail'
import { TopStrip } from './TopStrip'

export function AppShell() {
  const location = useLocation()
  const reduceMotion = useReducedMotion()

  return (
    <div className="min-h-screen bg-ink-950">
      <NavRail />
      <div className="min-h-screen md:pl-[78px]">
        <TopStrip />
        <motion.main
          key={location.pathname}
          initial={reduceMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className="mx-auto w-full max-w-[1680px] px-4 pb-24 pt-6 sm:px-6 sm:pt-8 md:pb-12 lg:px-8"
        >
          <Outlet />
        </motion.main>
      </div>
      <MobileNav />
    </div>
  )
}
