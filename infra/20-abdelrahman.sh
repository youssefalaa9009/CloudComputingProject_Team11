#!/usr/bin/env bash
export AWS_PROFILE=floci AWS_PAGER="" MSYS_NO_PATHCONV=1
export $(grep -v '^#' backend/.env | tr -d '\r' | xargs)
FUNCTION=ts-approval-service
mkdir -p out

echo "1/6 DynamoDB table TsApprovalEvents (timesheetId + eventKey)"
aws dynamodb create-table --table-name TsApprovalEvents \
  --attribute-definitions AttributeName=timesheetId,AttributeType=S AttributeName=eventKey,AttributeType=S \
  --key-schema AttributeName=timesheetId,KeyType=HASH AttributeName=eventKey,KeyType=RANGE \
  --billing-mode PAY_PER_REQUEST > /dev/null 2>&1
aws dynamodb wait table-exists --table-name TsApprovalEvents

echo "2/6 IAM role ts-approval-role"
aws iam create-role --role-name ts-approval-role \
  --assume-role-policy-document file://infra/iam/trust-lambda.json > /dev/null 2>&1
aws iam put-role-policy --role-name ts-approval-role --policy-name ts-approval-access \
  --policy-document file://infra/iam/abdelrahman-approval-policy.json

echo "3/6 SES: verify the sender address $NOTIFY_FROM_EMAIL"
aws ses verify-email-identity --email-address $NOTIFY_FROM_EMAIL

echo "4/6 SNS topic ts-overtime-approved (finance gets a copy of approved overtime)"
TOPIC_ARN=$(aws sns create-topic --name ts-overtime-approved --query TopicArn --output text)
aws sns subscribe --topic-arn $TOPIC_ARN --protocol email \
  --notification-endpoint ${FINANCE_EMAIL:-finance@timesheet.local} > /dev/null
echo "topic: $TOPIC_ARN"

echo "5/6 Lambda $FUNCTION"
cat > out/env-approval.json <<JSON
{ "Variables": {
  "DATABASE_URL": "$DATABASE_URL",
  "JWT_SECRET": "$JWT_SECRET",
  "INTERNAL_API_KEY": "$INTERNAL_API_KEY",
  "NOTIFY_FROM_EMAIL": "$NOTIFY_FROM_EMAIL",
  "OVERTIME_TOPIC_ARN": "$TOPIC_ARN",
  "CORS_ORIGINS": "http://localhost:4566",
  "TIMESHEET_FUNCTION_NAME": "ts-timesheet-service",
  "REPORTING_FUNCTION_NAME": "ts-reporting-service"
} }
JSON
if aws lambda get-function --function-name $FUNCTION > /dev/null 2>&1; then
  aws lambda update-function-code --function-name $FUNCTION --zip-file fileb://backend/lambda.zip > /dev/null
  aws lambda wait function-updated-v2 --function-name $FUNCTION
  aws lambda update-function-configuration --function-name $FUNCTION --environment file://out/env-approval.json > /dev/null
else
  aws lambda create-function --function-name $FUNCTION \
    --runtime nodejs24.x --handler services/approval/lambda.handler \
    --role arn:aws:iam::000000000000:role/ts-approval-role \
    --zip-file fileb://backend/lambda.zip --timeout 30 --memory-size 512 \
    --environment file://out/env-approval.json > /dev/null
fi
aws lambda wait function-active-v2 --function-name $FUNCTION

echo "6/6 API Gateway: my routes"
API_ID=$(aws apigatewayv2 get-apis --query "Items[?Name=='ts-http-api'].ApiId" --output text)
LAMBDA_ARN=arn:aws:lambda:us-east-1:000000000000:function:$FUNCTION
INTEGRATION_ID=$(aws apigatewayv2 get-integrations --api-id $API_ID \
  --query "Items[?IntegrationUri=='$LAMBDA_ARN'].IntegrationId" --output text)
if [ -z "$INTEGRATION_ID" ]; then
  INTEGRATION_ID=$(aws apigatewayv2 create-integration --api-id $API_ID \
    --integration-type AWS_PROXY --payload-format-version 2.0 \
    --integration-uri $LAMBDA_ARN --query IntegrationId --output text)
fi
for ROUTE in "GET /api/approvals/pending" "GET /api/approvals/timesheets/{id}" \
  "POST /api/approvals/timesheets/{id}/approve" "POST /api/approvals/timesheets/{id}/return" \
  "GET /api/approvals/history/{timesheetId}" \
  "POST /api/approvals/reminders/managers" "POST /api/approvals/reminders/employees"; do
  aws apigatewayv2 create-route --api-id $API_ID --route-key "$ROUTE" --target integrations/$INTEGRATION_ID > /dev/null 2>&1
  ROUTE_PATH=$(echo "$ROUTE" | cut -d ' ' -f 2)
  aws apigatewayv2 create-route --api-id $API_ID --route-key "OPTIONS $ROUTE_PATH" --target integrations/$INTEGRATION_ID > /dev/null 2>&1
done
aws lambda add-permission --function-name $FUNCTION --statement-id apigw-invoke \
  --action lambda:InvokeFunction --principal apigateway.amazonaws.com \
  --source-arn "arn:aws:execute-api:us-east-1:000000000000:$API_ID/*" > /dev/null 2>&1
echo "Done."
