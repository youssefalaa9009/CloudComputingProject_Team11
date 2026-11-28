const { SESv2Client, SendEmailCommand } = require('@aws-sdk/client-sesv2');
const { SNSClient, PublishCommand } = require('@aws-sdk/client-sns');

const ses = new SESv2Client({});
const sns = new SNSClient({});

function buildEmail(type, d) {
  if (type === 'Submitted' || type === 'Resubmitted') {
    return {
      subject: `${d.employeeName} ${type.toLowerCase()} the timesheet for ${d.weekStart}`,
      text: `Hello ${d.managerName},\n\n${d.employeeName} ${type.toLowerCase()} the timesheet for the week of ${d.weekStart} `
        + `(${d.regularHours} regular hours, ${d.overtimeHours} overtime hours).\nPlease review it in the Approvals page.`
    };
  }
  if (type === 'Returned') {
    return {
      subject: `Your timesheet for ${d.weekStart} was returned`,
      text: `Hello ${d.employeeName},\n\n${d.managerName} returned your timesheet for the week of ${d.weekStart}.\n\n`
        + `Comment: ${d.comment}\n\nPlease fix it and submit it again.`
    };
  }
  if (type === 'Approved') {
    return {
      subject: `Your timesheet for ${d.weekStart} was approved`,
      text: `Hello ${d.employeeName},\n\n${d.managerName} approved your timesheet for the week of ${d.weekStart}.`
    };
  }
  if (type === 'OverdueReminder') {
    const lines = d.items.map((i) => `- ${i.employeeName}, week of ${i.weekStart} (${i.daysWaiting} days)`).join('\n');
    return {
      subject: `${d.items.length} timesheet(s) waiting for your approval`,
      text: `Hello ${d.managerName},\n\nThese timesheets have been waiting 3 days or more:\n${lines}\n\nPlease review them in the Approvals page.`
    };
  }
  return {
    subject: `Please submit your timesheet for ${d.weekStart}`,
    text: `Hello ${d.employeeName},\n\nYour timesheet for the week of ${d.weekStart} is not submitted yet (${d.status}).\nPlease submit it for approval.`
  };
}

async function notify(type, to, details) {
  const email = buildEmail(type, details);
  try {
    await ses.send(new SendEmailCommand({
      FromEmailAddress: process.env.NOTIFY_FROM_EMAIL,
      Destination: { ToAddresses: [to] },
      Content: { Simple: { Subject: { Data: email.subject }, Body: { Text: { Data: email.text } } } }
    }));
    console.log(`email sent: ${type} to ${to}`);
    return 'sent';
  } catch (error) {
    console.error(`email failed: ${type} to ${to}`, error.message);
    return 'failed';
  }
}

async function announceOvertime(details) {
  if (!process.env.OVERTIME_TOPIC_ARN) return 'not configured';
  try {
    await sns.send(new PublishCommand({
      TopicArn: process.env.OVERTIME_TOPIC_ARN,
      Subject: `Overtime approved: ${details.employeeName}, week of ${details.weekStart}`,
      Message: `${details.managerName} approved ${details.overtimeHours} overtime hours for ${details.employeeName} `
        + `(week of ${details.weekStart}, timesheet ${details.timesheetId}).`
    }));
    console.log(`overtime alert published: ${details.timesheetId}`);
    return 'published';
  } catch (error) {
    console.error('overtime alert failed', error.message);
    return 'failed';
  }
}

module.exports = { notify, announceOvertime };
