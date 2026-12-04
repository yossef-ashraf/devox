# syntax=docker/dockerfile:1
FROM php:8.3-apache

# Extensions + mod_rewrite (pretty URLs / .htaccess)
RUN docker-php-ext-install pdo_mysql mysqli opcache \
 && a2enmod rewrite headers

# Serve /var/www/html/public instead of /var/www/html (keeps config & vendor out of the web root)
ENV APACHE_DOCUMENT_ROOT=/var/www/html/public
RUN sed -ri 's!/var/www/html!${APACHE_DOCUMENT_ROOT}!g' /etc/apache2/sites-available/*.conf \
 && sed -ri '/<Directory \/var\/www\/>/,/<\/Directory>/ s!AllowOverride None!AllowOverride All!' /etc/apache2/apache2.conf \
 && mv "$PHP_INI_DIR/php.ini-production" "$PHP_INI_DIR/php.ini"

COPY --chown=www-data:www-data . /var/www/html
