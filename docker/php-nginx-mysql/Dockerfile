# syntax=docker/dockerfile:1
FROM php:8.3-fpm-alpine

RUN docker-php-ext-install pdo_mysql opcache \
 && mv "$PHP_INI_DIR/php.ini-production" "$PHP_INI_DIR/php.ini"

WORKDIR /var/www/html
COPY --chown=www-data:www-data public ./public
