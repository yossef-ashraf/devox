# syntax=docker/dockerfile:1
# Laravel PHP-FPM image with two targets:
#   dev  → Xdebug, code mounted from the host        (compose default)
#   prod → code + vendor baked in, no dev dependencies (docker build --target prod .)

FROM php:8.3-fpm AS base

# install-php-extensions resolves system libraries for us (gd, intl, zip, ...)
COPY --from=mlocati/php-extension-installer:latest /usr/bin/install-php-extensions /usr/local/bin/
RUN install-php-extensions pdo_mysql mbstring exif pcntl bcmath gd zip intl redis opcache \
 && apt-get update && apt-get install -y --no-install-recommends git unzip \
 && rm -rf /var/lib/apt/lists/*

COPY --from=composer:2 /usr/bin/composer /usr/bin/composer

# Match www-data to your host user so files created in the container aren't owned by root
ARG UID=1000
ARG GID=1000
RUN groupmod -o -g "${GID}" www-data && usermod -o -u "${UID}" -g www-data www-data

COPY docker/php/local.ini /usr/local/etc/php/conf.d/zz-local.ini
WORKDIR /var/www/html

# ---------------------------------------------------------------- dev -------
FROM base AS dev
RUN install-php-extensions xdebug
COPY docker/php/xdebug.ini /usr/local/etc/php/conf.d/zz-xdebug.ini
USER www-data

# ---------------------------------------------------------------- prod ------
FROM base AS prod
RUN mv "$PHP_INI_DIR/php.ini-production" "$PHP_INI_DIR/php.ini"
COPY --chown=www-data:www-data . .
RUN composer install --no-dev --optimize-autoloader --no-interaction --no-progress \
 && chmod -R ug+rwX storage bootstrap/cache
USER www-data
