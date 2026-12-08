#!/usr/bin/env bash
# Creates the single production server (ADR 0036) with the AWS CLI. Run once in AWS CloudShell
# with bootstrap.sh next to it:
#   bash provision.sh <ssh-public-key-file> <admin-ip> [budget-alert-email]
# Safe to rerun: existing resources (found by name/tag) are reused.
set -euo pipefail
export AWS_REGION="${AWS_REGION:-ap-southeast-2}" AWS_PAGER=""
PUBKEY_FILE="${1:?ssh public key file}"
ADMIN_IP="${2:?admin ip for ssh}"
ALERT_EMAIL="${3:-}"
NAME=agp-prod
ACCOUNT="$(aws sts get-caller-identity --query Account --output text)"

echo "== budget alerts (USD 5 and 20 actual monthly spend)"
if [ -z "$ALERT_EMAIL" ]; then echo "   skipped (no email given)";
elif ! aws budgets describe-budget --account-id "$ACCOUNT" --budget-name agp-monthly >/dev/null 2>&1; then
  aws budgets create-budget --account-id "$ACCOUNT" \
    --budget '{"BudgetName":"agp-monthly","BudgetLimit":{"Amount":"20","Unit":"USD"},"TimeUnit":"MONTHLY","BudgetType":"COST"}' \
    --notifications-with-subscribers \
      "[{\"Notification\":{\"NotificationType\":\"ACTUAL\",\"ComparisonOperator\":\"GREATER_THAN\",\"Threshold\":25,\"ThresholdType\":\"PERCENTAGE\"},\"Subscribers\":[{\"SubscriptionType\":\"EMAIL\",\"Address\":\"$ALERT_EMAIL\"}]},{\"Notification\":{\"NotificationType\":\"ACTUAL\",\"ComparisonOperator\":\"GREATER_THAN\",\"Threshold\":100,\"ThresholdType\":\"PERCENTAGE\"},\"Subscribers\":[{\"SubscriptionType\":\"EMAIL\",\"Address\":\"$ALERT_EMAIL\"}]}]"
fi

echo "== ssh key"
aws ec2 describe-key-pairs --key-names "$NAME" >/dev/null 2>&1 ||
  aws ec2 import-key-pair --key-name "$NAME" --public-key-material "fileb://$PUBKEY_FILE" >/dev/null

echo "== security group (80/443 public, 22 from $ADMIN_IP only)"
VPC="$(aws ec2 describe-vpcs --filters Name=is-default,Values=true --query 'Vpcs[0].VpcId' --output text)"
SG="$(aws ec2 describe-security-groups --filters Name=group-name,Values="$NAME" Name=vpc-id,Values="$VPC" --query 'SecurityGroups[0].GroupId' --output text)"
if [ "$SG" = "None" ]; then
  SG="$(aws ec2 create-security-group --group-name "$NAME" --description "agp production web" --vpc-id "$VPC" --query GroupId --output text)"
  aws ec2 authorize-security-group-ingress --group-id "$SG" --ip-permissions \
    'IpProtocol=tcp,FromPort=80,ToPort=80,IpRanges=[{CidrIp=0.0.0.0/0}],Ipv6Ranges=[{CidrIpv6=::/0}]' \
    'IpProtocol=tcp,FromPort=443,ToPort=443,IpRanges=[{CidrIp=0.0.0.0/0}],Ipv6Ranges=[{CidrIpv6=::/0}]' \
    'IpProtocol=udp,FromPort=443,ToPort=443,IpRanges=[{CidrIp=0.0.0.0/0}],Ipv6Ranges=[{CidrIpv6=::/0}]' \
    "IpProtocol=tcp,FromPort=22,ToPort=22,IpRanges=[{CidrIp=$ADMIN_IP/32,Description=admin}]" >/dev/null
fi

echo "== instance type (first Free Tier eligible x86 type with >= 2 GiB)"
TYPE=""
for t in m7i-flex.large c7i-flex.large t3.small; do
  if [ "$(aws ec2 describe-instance-types --instance-types "$t" --query 'InstanceTypes[0].FreeTierEligible' --output text 2>/dev/null)" = "True" ]; then TYPE="$t"; break; fi
done
TYPE="${TYPE:-t3.small}"
echo "   $TYPE"

INSTANCE="$(aws ec2 describe-instances --filters Name=tag:Name,Values="$NAME" Name=instance-state-name,Values=pending,running,stopped \
  --query 'Reservations[0].Instances[0].InstanceId' --output text)"
if [ "$INSTANCE" = "None" ]; then
  echo "== launching Ubuntu 24.04"
  AMI="$(aws ssm get-parameter --name /aws/service/canonical/ubuntu/server/24.04/stable/current/amd64/hvm/ebs-gp3/ami-id --query Parameter.Value --output text)"
  INSTANCE="$(aws ec2 run-instances --image-id "$AMI" --instance-type "$TYPE" --key-name "$NAME" \
    --security-group-ids "$SG" --user-data file://bootstrap.sh \
    --metadata-options HttpTokens=required,HttpEndpoint=enabled \
    --block-device-mappings 'DeviceName=/dev/sda1,Ebs={VolumeSize=30,VolumeType=gp3,Encrypted=true,DeleteOnTermination=false}' \
    --tag-specifications "ResourceType=instance,Tags=[{Key=Name,Value=$NAME}]" "ResourceType=volume,Tags=[{Key=Name,Value=$NAME},{Key=backup,Value=agp-daily}]" \
    --query 'Instances[0].InstanceId' --output text)"
  aws ec2 wait instance-running --instance-ids "$INSTANCE"
fi

echo "== static public IP"
EIP="$(aws ec2 describe-addresses --filters Name=tag:Name,Values="$NAME" --query 'Addresses[0].AllocationId' --output text)"
if [ "$EIP" = "None" ]; then
  EIP="$(aws ec2 allocate-address --domain vpc --tag-specifications "ResourceType=elastic-ip,Tags=[{Key=Name,Value=$NAME}]" --query AllocationId --output text)"
fi
aws ec2 associate-address --instance-id "$INSTANCE" --allocation-id "$EIP" >/dev/null

echo "== daily disk snapshots, kept 7 days"
if [ "$(aws dlm get-lifecycle-policies --query 'length(Policies[?Description==`agp-daily`])' --output text)" = "0" ]; then
  aws dlm create-default-role --resource-type snapshot >/dev/null 2>&1 || true
  sleep 10
  aws dlm create-lifecycle-policy --description agp-daily --state ENABLED \
    --execution-role-arn "arn:aws:iam::$ACCOUNT:role/AWSDataLifecycleManagerDefaultRole" \
    --policy-details '{"ResourceTypes":["VOLUME"],"TargetTags":[{"Key":"backup","Value":"agp-daily"}],"Schedules":[{"Name":"daily","CreateRule":{"Interval":24,"IntervalUnit":"HOURS","Times":["16:00"]},"RetainRule":{"Count":7},"CopyTags":true}]}' >/dev/null
fi

IP="$(aws ec2 describe-addresses --allocation-ids "$EIP" --query 'Addresses[0].PublicIp' --output text)"
echo
echo "READY instance=$INSTANCE type=$TYPE ip=$IP region=$AWS_REGION"
