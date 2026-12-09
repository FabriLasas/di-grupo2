import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { Navigate, useLocation } from 'react-router'
import * as api from '../api/endpoints.js'
import { PhoneScreen } from '../screens/PhoneScreen.jsx'
import { disablePushHere } from '../lib/push.js'

const Ctx = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  // true justo después de eliminar la cuenta: las pantallas protegidas mandan al menú, no a "Ingresar"
  const [deleted, setDeleted] = useState(false)

  useEffect(() => {
    let alive = true
    api.me().then((r) => alive && setUser(r.user)).catch(() => alive && setUser(null)).finally(() => alive && setLoading(false))
    return () => { alive = false }
  }, [])

  const value = useMemo(() => ({
    user,
    loading,
    deleted,
    login: async (body) => { const r = await api.login(body); setDeleted(false); setUser(r.user); return r.user },
    register: async (body) => { const r = await api.register(body); setDeleted(false); setUser(r.user); return r.user },
    loginGoogle: async (credential) => { const r = await api.loginGoogle(credential); setDeleted(false); setUser(r.user); return r.user },
    savePhone: async (telefono) => { const r = await api.updateMe({ telefono }); setUser(r.user); return r.user },
    updateProfile: async (body) => { const r = await api.updateMe(body); setUser(r.user); return r.user },
    changePassword: (actual, nueva) => api.changePassword({ actual, nueva }),
    // antes de cerrar sesión se da de baja este navegador: en un celular compartido no le llegan avisos de otra cuenta
    logout: async () => { await disablePushHere(); try { await api.logout() } finally { setUser(null) } },
    deleteAccount: async () => { await api.deleteMe(); await disablePushHere({ tellServer: false }); setDeleted(true); setUser(null) },
    // el link puede abrirse sin sesión o con otra cuenta: sólo se actualiza si es el mismo usuario
    verifyEmail: async (token) => { const r = await api.verifyEmail(token); setUser((u) => (u && u.id === r.user.id ? r.user : u)); return r.user },
    resetPassword: async (token, password) => { const r = await api.resetPassword(token, password); setDeleted(false); setUser(r.user); return r.user },
  }), [user, loading, deleted])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAuth() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAuth fuera de AuthProvider')
  return v
}

/** Sin sesión, manda a /ingresar y vuelve a la ruta pedida. Sin teléfono (cuenta de Google), lo pide primero. */
export function RequireAuth({ children }) {
  const { user, loading, deleted } = useAuth()
  const loc = useLocation()
  if (loading) return <section className="card" aria-busy="true"><div className="skeleton" /></section>
  if (!user && deleted) return <Navigate to="/" replace />
  if (!user) return <Navigate to={`/ingresar?volver=${encodeURIComponent(loc.pathname + loc.search)}`} replace />
  if (!user.telefono) return <PhoneScreen />
  return children
}
