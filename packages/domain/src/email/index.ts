export {
  emailConfig,
  fromWithName,
  EmailNotConfiguredError,
  sendEmail,
  setEmailTransportOverride,
  type EmailMessage,
  type EmailTransport,
} from "./mailer";
export {
  invitationEmail,
  leadAlertEmail,
  leadFollowUpEmail,
  passwordResetEmail,
  verifyEmailMessage,
  weeklyReportEmail,
  clientReportEmail,
  type WeeklyBrandSummary,
} from "./templates";
