export function getAuthErrorMessage(error) {
  switch (error?.code) {
    case 'invalid_credentials':
      return '이메일 또는 비밀번호를 확인해 주세요.'
    case 'email_not_confirmed':
      return '이메일 인증을 완료한 뒤 로그인해 주세요.'
    case 'user_already_exists':
      return '이미 가입된 이메일이에요. 로그인해 주세요.'
    case 'weak_password':
      return '비밀번호는 8자 이상으로 입력해 주세요.'
    case 'over_email_send_rate_limit':
      return '인증 메일 요청이 많아요. 잠시 후 다시 시도해 주세요.'
    default:
      return error?.message || '요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.'
  }
}
