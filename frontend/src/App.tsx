import { useEffect, useState } from 'react'
import { LandingView } from './views/LandingView'
import { SignUpView } from './views/SignUpView'

type Route = 'landing' | 'signup'

function readRoute(): Route {
  return window.location.hash.startsWith('#/signup') ? 'signup' : 'landing'
}

export default function App() {
  const [route, setRoute] = useState<Route>(readRoute)

  useEffect(() => {
    const handleHashChange = () => setRoute(readRoute())
    window.addEventListener('hashchange', handleHashChange)
    return () => window.removeEventListener('hashchange', handleHashChange)
  }, [])

  useEffect(() => {
    if (route === 'signup' || window.location.hash === '#/') {
      window.scrollTo({ top: 0 })
    }
  }, [route])

  return route === 'signup' ? <SignUpView /> : <LandingView />
}
