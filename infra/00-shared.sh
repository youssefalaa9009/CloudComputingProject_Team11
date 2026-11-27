#!/usr/bin/env bash
export AWS_PROFILE=floci AWS_PAGER="" MSYS_NO_PATHCONV=1

echo "1/3 Neon: create the tables and the demo data (uses backend/.env)"
(cd backend && npm install --no-audit --no-fund --loglevel=error && npm run db:schema && npm run db:seed)

echo "2/3 Build backend/lambda.zip (all 3 lambdas use this zip)"
(cd backend && npm run zip --silent)

echo "3/3 API Gateway: one HTTP API for all 3 services"
API_ID=$(aws apigatewayv2 get-apis --query "Items[?Name=='ts-http-api'].ApiId" --output text)
if [ -z "$API_ID" ]; then
  API_ID=$(aws apigatewayv2 create-api --name ts-http-api --protocol-type HTTP --query ApiId --output text)
  aws apigatewayv2 create-stage --api-id $API_ID --stage-name '$default' --auto-deploy > /dev/null
fi
echo "API: http://$API_ID.execute-api.localhost.floci.io:4566"
