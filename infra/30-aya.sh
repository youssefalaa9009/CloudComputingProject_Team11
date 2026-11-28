#!/usr/bin/env bash
export AWS_PROFILE=floci AWS_PAGER="" MSYS_NO_PATHCONV=1
export $(grep -v '^#' backend/.env | tr -d '\r' | xargs)
FUNCTION=ts-reporting-service
mkdir -p out

echo "1/5 DynamoDB table TsReportRuns"
aws dynamodb create-table --table-name TsReportRuns \
  --attribute-definitions AttributeName=runId,AttributeType=S \
  --key-schema AttributeName=runId,KeyType=HASH \
  --billing-mode PAY_PER_REQUEST > /dev/null 2>&1
aws dynamodb wait table-exists --table-name TsReportRuns

echo "2/5 SSM Parameter Store: pay settings"
aws ssm put-parameter --name /timesheet-app/hourly-rate --type String --value 120 --overwrite > /dev/null
aws ssm put-parameter --name /timesheet-app/overtime-multiplier --type String --value 1.5 --overwrite > /dev/null
aws ssm put-parameter --name /timesheet-app/currency --type String --value EGP --overwrite > /dev/null
aws ssm get-parameters-by-path --path /timesheet-app --query "Parameters[].[Name,Value]" --output table

echo "3/5 IAM role ts-reporting-role"
aws iam create-role --role-name ts-reporting-role \
  --assume-role-policy-document file://infra/iam/trust-lambda.json > /dev/null 2>&1
aws iam put-role-policy --role-name ts-reporting-role --policy-name ts-reporting-access \
  --policy-document file://infra/iam/aya-reporting-policy.json

echo "4/5 Lambda $FUNCTION"
cat > out/env-reporting.json <<JSON
{ "Variables": {
  "DATABASE_URL": "$DATABASE_URL",
  "JWT_SECRET": "$JWT_SECRET",
  "INTERNAL_API_KEY": "$INTERNAL_API_KEY",
  "CORS_ORIGINS": "http://localhost:4566",
  "TIMESHEET_FUNCTION_NAME": "ts-timesheet-service"
} }
JSON
if aws lambda get-function --function-name $FUNCTION > /dev/null 2>&1; then
  aws lambda update-function-code --function-name $FUNCTION --zip-file fileb://backend/lambda.zip > /dev/null
  aws lambda wait function-updated-v2 --function-name $FUNCTION
  aws lambda update-function-configuration --function-name $FUNCTION --environment file://out/env-reporting.json > /dev/null
else
  aws lambda create-function --function-name $FUNCTION \
    --runtime nodejs24.x --handler services/reporting/lambda.handler \
    --role arn:aws:iam::000000000000:role/ts-reporting-role \
    --zip-file fileb://backend/lambda.zip --timeout 30 --memory-size 512 \
    --environment file://out/env-reporting.json > /dev/null
fi
aws lambda wait function-active-v2 --function-name $FUNCTION

echo "5/5 API Gateway: my routes"
API_ID=$(aws apigatewayv2 get-apis --query "Items[?Name=='ts-http-api'].ApiId" --output text)
LAMBDA_ARN=arn:aws:lambda:us-east-1:000000000000:function:$FUNCTION
INTEGRATION_ID=$(aws apigatewayv2 get-integrations --api-id $API_ID \
  --query "Items[?IntegrationUri=='$LAMBDA_ARN'].IntegrationId" --output text)
if [ -z "$INTEGRATION_ID" ]; then
  INTEGRATION_ID=$(aws apigatewayv2 create-integration --api-id $API_ID \
    --integration-type AWS_PROXY --payload-format-version 2.0 \
    --integration-uri $LAMBDA_ARN --query IntegrationId --output text)
fi
for ROUTE in "GET /api/projects" "POST /api/projects" "GET /api/projects/mine" "PATCH /api/projects/{id}" \
  "GET /api/projects/{id}/assignments" "POST /api/projects/{id}/assignments" \
  "DELETE /api/projects/{id}/assignments/{employeeId}" \
  "GET /api/team" "PUT /api/team/{employeeId}" "DELETE /api/team/{employeeId}" \
  "GET /api/reports/hours-by-project" "GET /api/reports/hours-by-employee" \
  "GET /api/reports/history" "GET /api/reports/settings"; do
  aws apigatewayv2 create-route --api-id $API_ID --route-key "$ROUTE" --target integrations/$INTEGRATION_ID > /dev/null 2>&1
  ROUTE_PATH=$(echo "$ROUTE" | cut -d ' ' -f 2)
  aws apigatewayv2 create-route --api-id $API_ID --route-key "OPTIONS $ROUTE_PATH" --target integrations/$INTEGRATION_ID > /dev/null 2>&1
done
aws lambda add-permission --function-name $FUNCTION --statement-id apigw-invoke \
  --action lambda:InvokeFunction --principal apigateway.amazonaws.com \
  --source-arn "arn:aws:execute-api:us-east-1:000000000000:$API_ID/*" > /dev/null 2>&1
echo "Done."
