#!/bin/sh

# make secrets from docker swarm secrets manager available to all processes launched from shell
# file has been given execute permissions

export VAPID_PRIVATE_KEY=$(cat /run/secrets/VAPID_PRIVATE_KEY)
export SQL_PASSWORD=$(cat /run/secrets/SQL_PASSWORD)
export SECRET_KEY=$(cat /run/secrets/DJANGO_SECRET_KEY)
export DJANGO_SECRET_KEY=$(cat /run/secrets/DJANGO_SECRET_KEY)
export SQL_HOST="mysql"
export SQL_USER="root"
export SQL_DATABASE="ubyssey"

exec "$@"