const { SESv2Client, SendEmailCommand } = require('@aws-sdk/client-sesv2');

const ses = new SESv2Client({});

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

module.exports = { notify };
