/**
 * Server messages arrive as English prose with a stable code. The page renders
 * the code's own copy in the language the student is reading, and falls back
 * to the text the server sent if the code is one this build does not know.
 */
export const API_MESSAGE_TEXT: Record<string, string> = {
  "auth.too_many_accounts_were_created": "Too many accounts were created from this connection. Please try again in an hour.",
  "auth.please_enter_a_valid_email": "Please enter a valid email address.",
  "auth.password_recovery_is_temporarily_unavailable": "Password recovery is temporarily unavailable. Please try again later.",
  "auth.too_many_attempts_request_a": "Too many attempts. Request a new reset link later.",
  "auth.this_password_reset_link_is": "This password reset link is invalid or has expired. Request a new one.",
  "auth.password_must_be_between_8": "Password must be between 8 and 72 UTF-8 bytes.",
  "auth.your_password_has_been_updated": "Your password has been updated. Please sign in with your new password.",
  "auth.could_not_reset_your_password": "Could not reset your password. Please try again.",
  "auth.too_many_attempts_please_try": "Too many attempts. Please try again in a few minutes.",
  "auth.this_confirmation_link_is_invalid": "This confirmation link is invalid or has expired. Request a new one.",
  "auth.this_link_was_sent_to": "This link was sent to a different address. Request a new one.",
  "auth.could_not_confirm_your_address": "Could not confirm your address. Please try again.",
  "auth.please_sign_in": "Please sign in.",
  "auth.your_email_address_is_already": "Your email address is already confirmed.",
  "auth.we_have_just_sent_a": "We have just sent a link. Please wait a few minutes before asking again.",
  "auth.we_could_not_send_the": "We could not send the email just now. Please try again in a few minutes.",
  "auth.we_sent_a_new_confirmation": "We sent a new confirmation link. Check your inbox, and your spam folder.",
  "auth.could_not_sign_out_please": "Could not sign out. Please try again.",
  "auth.enter_your_password_to_confirm": "Enter your password to confirm.",
  "auth.too_many_attempts_try_again": "Too many attempts. Try again later.",
  "auth.an_admin_account_cannot_be": "An admin account cannot be closed from here. Add a second admin first, then close this one from that account.",
  "auth.that_password_is_not_correct": "That password is not correct.",
  "auth.could_not_close_the_account": "Could not close the account. Please try again.",
  "auth.your_account_has_been_closed": "Your account has been closed and your data removed.",
  "auth.could_not_load_your_profile": "Could not load your profile.",
  "auth.profile_fields_must_be_text": "Profile fields must be text with a maximum of 160 characters.",
  "auth.first_and_last_name_are": "First and last name are required (maximum 80 characters each).",
  "auth.profile_saved": "Profile saved.",
  "auth.could_not_save_your_profile": "Could not save your profile. Please try again.",
  "auth.not_authenticated": "Not authenticated",
  "auth.invalid_or_expired_session": "Invalid or expired session",
  "auth.internal_server_error": "Internal server error",
};

export function apiMessage(
  payload: { code?: string; message?: string } | null | undefined,
  t: (english: string) => string,
  fallback = ""
): string {
  if (!payload) return fallback;
  const known = payload.code ? API_MESSAGE_TEXT[payload.code] : undefined;
  return t(known ?? payload.message ?? fallback);
}
