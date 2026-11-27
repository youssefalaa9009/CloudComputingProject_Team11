const serverless = require('serverless-http');
const { createApp } = require('../../app');
const { runWeeklyDrafts } = require('./weeklyDraftsJob');

const http = serverless(createApp(['auth', 'timesheet']));

module.exports.handler = async (event, context) => {
  if (event && event.job === 'create-weekly-drafts') {
    return runWeeklyDrafts({ weekStart: event.weekStart });
  }
  return http(event, context);
};
