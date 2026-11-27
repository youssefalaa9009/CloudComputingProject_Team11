#!/usr/bin/env bash
export AWS_PROFILE=floci AWS_PAGER="" MSYS_NO_PATHCONV=1

API_ID=$(aws apigatewayv2 get-apis --query "Items[?Name=='ts-http-api'].ApiId" --output text)
API_URL=http://$API_ID.execute-api.localhost.floci.io:4566

echo "1/2 Put the api address in frontend/js/config.js"
sed -i "s#^const FLOCI_API = .*#const FLOCI_API = '$API_URL';#" frontend/js/config.js
grep "^const FLOCI_API" frontend/js/config.js

echo "2/2 Upload the website to the S3 bucket ts-frontend-web"
aws s3 mb s3://ts-frontend-web > /dev/null 2>&1
aws s3 cp frontend s3://ts-frontend-web --recursive --exclude package.json > /dev/null
aws s3 ls s3://ts-frontend-web --recursive

echo "Website: http://localhost:4566/ts-frontend-web/index.html"
