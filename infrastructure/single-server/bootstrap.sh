#!/bin/bash
# EC2 user data for Ubuntu 24.04: Docker, swap, automatic security updates, /opt/agp.
set -euxo pipefail
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y docker.io docker-compose-v2 docker-buildx unattended-upgrades
systemctl enable --now docker
usermod -aG docker ubuntu
if [ ! -f /swapfile ]; then
  fallocate -l 4G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi
mkdir -p /opt/agp && chown ubuntu:ubuntu /opt/agp
touch /opt/agp/bootstrap-done
