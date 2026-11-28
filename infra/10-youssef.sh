#!/usr/bin/env bash
export AWS_PROFILE=floci AWS_PAGER="" MSYS_NO_PATHCONV=1
export $(grep -v '^#' backend/.env | tr -d '\r' | xargs)
FUNCTION=ts-timesheet-service
mkdir -p out

echo "1/8 DynamoDB table TsHolidayCache"
aws dynamodb create-table --table-name TsHolidayCache \
  --attribute-definitions AttributeName=cacheKey,AttributeType=S \
  --key-schema AttributeName=cacheKey,KeyType=HASH \
  --billing-mode PAY_PER_REQUEST > /dev/null 2>&1
aws dynamodb wait table-exists --table-name TsHolidayCache

echo "2/8 KMS key for the overtime reason and notes (alias/timesheet-notes)"
KMS_ALIAS=alias/timesheet-notes
KEY_ID=$(aws kms describe-key --key-id $KMS_ALIAS --query KeyMetadata.KeyId --output text 2>/dev/null)
if [ -z "$KEY_ID" ]; then
  KEY_ID=$(aws kms create-key --description "Timesheet service: overtime reasons and notes" \
    --query KeyMetadata.KeyId --output text)
  aws kms create-alias --alias-name $KMS_ALIAS --target-key-id $KEY_ID
fi
echo "key: $KEY_ID"

echo "3/8 Secrets Manager: Calendarific API key (ts/calendarific)"
aws secretsmanager create-secret --name ts/calendarific --secret-string "$CALENDARIFIC_API_KEY" > /dev/null 2>&1 \
  || aws secretsmanager put-secret-value --secret-id ts/calendarific --secret-string "$CALENDARIFIC_API_KEY" > /dev/null

echo "4/8 IAM role ts-timesheet-role (the policy gets the real key ARN)"
aws iam create-role --role-name ts-timesheet-role \
  --assume-role-policy-document file://infra/iam/trust-lambda.json > /dev/null 2>&1
sed "s/KMS_KEY_ID/$KEY_ID/" infra/iam/youssef-timesheet-policy.json > out/youssef-timesheet-policy.json
aws iam put-role-policy --role-name ts-timesheet-role --policy-name ts-timesheet-access \
  --policy-document file://out/youssef-timesheet-policy.json

echo "5/8 Lambda $FUNCTION"
cat > out/env-timesheet.json <<JSON
{ "Variables": {
  "DATABASE_URL": "$DATABASE_URL",
  "JWT_SECRET": "$JWT_SECRET",
  "INTERNAL_API_KEY": "$INTERNAL_API_KEY",
  "CALENDARIFIC_SECRET_ID": "ts/calendarific",
  "KMS_KEY_ID": "$KMS_ALIAS",
  "CORS_ORIGINS": "http://localhost:4566",
  "APPROVAL_FUNCTION_NAME": "ts-approval-service",
  "REPORTING_FUNCTION_NAME": "ts-reporting-service"
} }
JSON
if aws lambda get-function --function-name $FUNCTION > /dev/null 2>&1; then
  aws lambda update-function-code --function-name $FUNCTION --zip-file fileb://backend/lambda.zip > /dev/null
  aws lambda wait function-updated-v2 --function-name $FUNCTION
  aws lambda update-function-configuration --function-name $FUNCTION --environment file://out/env-timesheet.json > /dev/null
else
  aws lambda create-function --function-name $FUNCTION \
    --runtime nodejs24.x --handler services/timesheet/lambda.handler \
    --role arn:aws:iam::000000000000:role/ts-timesheet-role \
    --zip-file fileb://backend/lambda.zip --timeout 30 --memory-size 512 \
    --environment file://out/env-timesheet.json > /dev/null
fi
aws lambda wait function-active-v2 --function-name $FUNCTION

echo "6/8 API Gateway: my routes"
API_ID=$(aws apigatewayv2 get-apis --query "Items[?Name=='ts-http-api'].ApiId" --output text)
LAMBDA_ARN=arn:aws:lambda:us-east-1:000000000000:function:$FUNCTION
INTEGRATION_ID=$(aws apigatewayv2 get-integrations --api-id $API_ID \
  --query "Items[?IntegrationUri=='$LAMBDA_ARN'].IntegrationId" --output text)
if [ -z "$INTEGRATION_ID" ]; then
  INTEGRATION_ID=$(aws apigatewayv2 create-integration --api-id $API_ID \
    --integration-type AWS_PROXY --payload-format-version 2.0 \
    --integration-uri $LAMBDA_ARN --query IntegrationId --output text)
fi
for ROUTE in "GET /api/health" "POST /api/auth/login" "GET /api/auth/me" \
  "GET /api/users" "POST /api/users" "PATCH /api/users/{id}" \
  "GET /api/timesheets" "POST /api/timesheets" "GET /api/timesheets/{id}" "DELETE /api/timesheets/{id}" \
  "POST /api/timesheets/{id}/entries" "PUT /api/timesheets/{id}/entries/{entryId}" \
  "DELETE /api/timesheets/{id}/entries/{entryId}" "POST /api/timesheets/{id}/submit"; do
  aws apigatewayv2 create-route --api-id $API_ID --route-key "$ROUTE" --target integrations/$INTEGRATION_ID > /dev/null 2>&1
  ROUTE_PATH=$(echo "$ROUTE" | cut -d ' ' -f 2)
  aws apigatewayv2 create-route --api-id $API_ID --route-key "OPTIONS $ROUTE_PATH" --target integrations/$INTEGRATION_ID > /dev/null 2>&1
done
aws lambda add-permission --function-name $FUNCTION --statement-id apigw-invoke \
  --action lambda:InvokeFunction --principal apigateway.amazonaws.com \
  --source-arn "arn:aws:execute-api:us-east-1:000000000000:$API_ID/*" > /dev/null 2>&1

echo "7/8 EventBridge Scheduler: weekly drafts every Sunday 00:05 (Cairo time)"
aws iam create-role --role-name ts-scheduler-role \
  --assume-role-policy-document file://infra/iam/trust-scheduler.json > /dev/null 2>&1
aws iam put-role-policy --role-name ts-scheduler-role --policy-name ts-scheduler-invoke \
  --policy-document file://infra/iam/youssef-scheduler-policy.json
cat > out/schedule-target.json <<JSON
{
  "Arn": "$LAMBDA_ARN",
  "RoleArn": "arn:aws:iam::000000000000:role/ts-scheduler-role",
  "Input": "{\"job\": \"create-weekly-drafts\"}"
}
JSON
aws scheduler create-schedule --name ts-weekly-drafts \
  --schedule-expression "cron(5 0 ? * SUN *)" --schedule-expression-timezone Africa/Cairo \
  --flexible-time-window Mode=OFF --target file://out/schedule-target.json > /dev/null 2>&1
aws scheduler get-schedule --name ts-weekly-drafts --query "[Name,ScheduleExpression]" --output text

echo "8/8 Test: health check through api gateway"
curl -s http://$API_ID.execute-api.localhost.floci.io:4566/api/health; echo
