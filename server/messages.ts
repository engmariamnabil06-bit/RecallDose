/**
 * Every student-facing message the API returns carries a stable code beside
 * its English text. The client renders the code's own Arabic, so rewording a
 * message here can never silently drop a student back into English.
 */
export type ApiMessage = { code: string; message: string };

const M = {
  too_many_accounts_were_created: { code: "auth.too_many_accounts_were_created", message: "Too many accounts were created from this connection. Please try again in an hour." },
  please_enter_a_valid_email: { code: "auth.please_enter_a_valid_email", message: "Please enter a valid email address." },
  password_recovery_is_temporarily_unavailable: { code: "auth.password_recovery_is_temporarily_unavailable", message: "Password recovery is temporarily unavailable. Please try again later." },
  too_many_attempts_request_a: { code: "auth.too_many_attempts_request_a", message: "Too many attempts. Request a new reset link later." },
  this_password_reset_link_is: { code: "auth.this_password_reset_link_is", message: "This password reset link is invalid or has expired. Request a new one." },
  password_must_be_between_8: { code: "auth.password_must_be_between_8", message: "Password must be between 8 and 72 UTF-8 bytes." },
  your_password_has_been_updated: { code: "auth.your_password_has_been_updated", message: "Your password has been updated. Please sign in with your new password." },
  could_not_reset_your_password: { code: "auth.could_not_reset_your_password", message: "Could not reset your password. Please try again." },
  too_many_attempts_please_try: { code: "auth.too_many_attempts_please_try", message: "Too many attempts. Please try again in a few minutes." },
  this_confirmation_link_is_invalid: { code: "auth.this_confirmation_link_is_invalid", message: "This confirmation link is invalid or has expired. Request a new one." },
  this_link_was_sent_to: { code: "auth.this_link_was_sent_to", message: "This link was sent to a different address. Request a new one." },
  could_not_confirm_your_address: { code: "auth.could_not_confirm_your_address", message: "Could not confirm your address. Please try again." },
  please_sign_in: { code: "auth.please_sign_in", message: "Please sign in." },
  your_email_address_is_already: { code: "auth.your_email_address_is_already", message: "Your email address is already confirmed." },
  we_have_just_sent_a: { code: "auth.we_have_just_sent_a", message: "We have just sent a link. Please wait a few minutes before asking again." },
  we_could_not_send_the: { code: "auth.we_could_not_send_the", message: "We could not send the email just now. Please try again in a few minutes." },
  we_sent_a_new_confirmation: { code: "auth.we_sent_a_new_confirmation", message: "We sent a new confirmation link. Check your inbox, and your spam folder." },
  could_not_sign_out_please: { code: "auth.could_not_sign_out_please", message: "Could not sign out. Please try again." },
  enter_your_password_to_confirm: { code: "auth.enter_your_password_to_confirm", message: "Enter your password to confirm." },
  too_many_attempts_try_again: { code: "auth.too_many_attempts_try_again", message: "Too many attempts. Try again later." },
  an_admin_account_cannot_be: { code: "auth.an_admin_account_cannot_be", message: "An admin account cannot be closed from here. Add a second admin first, then close this one from that account." },
  that_password_is_not_correct: { code: "auth.that_password_is_not_correct", message: "That password is not correct." },
  could_not_close_the_account: { code: "auth.could_not_close_the_account", message: "Could not close the account. Please try again." },
  your_account_has_been_closed: { code: "auth.your_account_has_been_closed", message: "Your account has been closed and your data removed." },
  could_not_load_your_profile: { code: "auth.could_not_load_your_profile", message: "Could not load your profile." },
  profile_fields_must_be_text: { code: "auth.profile_fields_must_be_text", message: "Profile fields must be text with a maximum of 160 characters." },
  first_and_last_name_are: { code: "auth.first_and_last_name_are", message: "First and last name are required (maximum 80 characters each)." },
  profile_saved: { code: "auth.profile_saved", message: "Profile saved." },
  could_not_save_your_profile: { code: "auth.could_not_save_your_profile", message: "Could not save your profile. Please try again." },
  not_authenticated: { code: "auth.not_authenticated", message: "Not authenticated" },
  invalid_or_expired_session: { code: "auth.invalid_or_expired_session", message: "Invalid or expired session" },
  internal_server_error: { code: "auth.internal_server_error", message: "Internal server error" },
} satisfies Record<string, ApiMessage>;

export default M;
