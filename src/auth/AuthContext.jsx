import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { isSupabaseConfigured, supabase } from './supabase'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [loading, setLoading] = useState(isSupabaseConfigured)

  useEffect(() => {
    if (!supabase) return undefined

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession)
      setLoading(false)
    })

    return () => subscription.unsubscribe()
  }, [])

  const signIn = useCallback((email, password) => {
    if (!supabase) throw new Error('Supabase 연결 설정이 필요합니다.')
    return supabase.auth.signInWithPassword({ email, password })
  }, [])

  const signUp = useCallback((email, password) => {
    if (!supabase) throw new Error('Supabase 연결 설정이 필요합니다.')
    return supabase.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: window.location.origin },
    })
  }, [])

  const signOut = useCallback(() => {
    if (!supabase) throw new Error('Supabase 연결 설정이 필요합니다.')
    return supabase.auth.signOut()
  }, [])

  const updatePassword = useCallback((password) => {
    if (!supabase) throw new Error('Supabase 연결 설정이 필요합니다.')
    return supabase.auth.updateUser({ password })
  }, [])

  const deleteAccount = useCallback(async () => {
    if (!supabase) throw new Error('Supabase 연결 설정이 필요합니다.')

    const { data, error } = await supabase.functions.invoke('delete-account', { body: {} })
    if (error) {
      try {
        const response = error.context
        if (response && typeof response.clone === 'function') {
          const body = await response.clone().json()
          if (body?.message) return { data: null, error: new Error(body.message) }
        }
      } catch {
        // Keep the Supabase Functions error if the response has no JSON body.
      }
      return { data: null, error }
    }

    await supabase.auth.signOut({ scope: 'local' })
    return { data, error: null }
  }, [])

  const value = useMemo(() => ({
    user: session?.user ?? null,
    session,
    loading,
    configured: isSupabaseConfigured,
    signIn,
    signUp,
    signOut,
    updatePassword,
    deleteAccount,
  }), [session, loading, signIn, signUp, signOut, updatePassword, deleteAccount])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// This hook is intentionally colocated with its context provider.
// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth는 AuthProvider 안에서 사용해야 합니다.')
  return context
}
