import { createContext, useContext, useEffect, useState, ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'

export type Profile = { id: string; alias: string; role: 'member' | 'moderator' | 'admin'; banned: boolean }
type Ctx = { session: Session | null; profile: Profile | null; loading: boolean; refresh: () => void }
const AuthCtx = createContext<Ctx>({ session: null, profile: null, loading: true, refresh: () => {} })
export const useAuth = () => useContext(AuthCtx)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setLoading(false) })
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  const uid = session?.user.id
  useEffect(() => {
    if (!uid) { setProfile(null); return }
    supabase.from('profiles').select('id,alias,role,banned').eq('id', uid).single()
      .then(({ data }) => setProfile((data as Profile) ?? null))
  }, [uid, tick])

  return <AuthCtx.Provider value={{ session, profile, loading, refresh: () => setTick(t => t + 1) }}>{children}</AuthCtx.Provider>
}
