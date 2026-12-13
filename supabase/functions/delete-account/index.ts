import { createClient } from 'npm:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

function getDefaultKeySetValue(variableName: string) {
  const value = Deno.env.get(variableName)
  if (!value) return ''

  try {
    const keys = JSON.parse(value)
    return typeof keys.default === 'string' ? keys.default : ''
  } catch {
    return ''
  }
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  if (request.method !== 'POST') {
    return jsonResponse({ message: '요청 방식을 확인해 주세요.' }, 405)
  }

  const authorization = request.headers.get('Authorization') || ''
  const accessToken = authorization.match(/^Bearer\s+(.+)$/i)?.[1]
  if (!accessToken) {
    return jsonResponse({ message: '로그인 후 다시 시도해 주세요.' }, 401)
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') || ''
  const publishableKey = getDefaultKeySetValue('SUPABASE_PUBLISHABLE_KEYS')
    || Deno.env.get('SUPABASE_ANON_KEY')
    || ''
  const secretKey = getDefaultKeySetValue('SUPABASE_SECRET_KEYS')
    || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    || ''

  if (!supabaseUrl || !publishableKey || !secretKey) {
    console.error('Delete account function is missing Supabase configuration.')
    return jsonResponse({ message: '회원 탈퇴 기능의 서버 설정이 완료되지 않았어요.' }, 500)
  }

  try {
    const userClient = createClient(supabaseUrl, publishableKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })
    const { data: { user }, error: userError } = await userClient.auth.getUser(accessToken)

    if (userError || !user) {
      return jsonResponse({ message: '로그인 정보를 확인할 수 없어요. 다시 로그인해 주세요.' }, 401)
    }

    const adminClient = createClient(supabaseUrl, secretKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })
    const { error: deleteError } = await adminClient.auth.admin.deleteUser(user.id, false)

    if (deleteError) {
      console.error('Supabase account deletion failed:', deleteError.message)
      return jsonResponse({ message: '계정을 삭제하지 못했어요. 잠시 후 다시 시도해 주세요.' }, 500)
    }

    return jsonResponse({ ok: true })
  } catch (error) {
    console.error('Delete account function failed:', error)
    return jsonResponse({ message: '회원 탈퇴를 처리하지 못했어요. 잠시 후 다시 시도해 주세요.' }, 500)
  }
})
