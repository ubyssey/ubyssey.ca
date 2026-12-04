# flake8: noqa
# isort: skip_file

"""
base.py, default settings, originating from Dispatch module.
Use: place .env file containing app configuration in /ubyssey.ca/

Part of the 12factor app philosophy is to keep config seperate from code. Typically, the environment variables are used for the config.
This code's primary job therefore ought to be retrieving the config from the environment rather than hardcoding in config settings.

Having these imported from Dispatch is too "magical" to be desirable, even if Dispatch is an explict dependency.
Don't Repeat Yourself, yes, but "redundancy" isn't bad if it's accross what are nominally entirely different projects!
More Pythonic is: Explicit rather than implicit.

Environment variable stuff is based on the following document from Google CodeLabs
https://codelabs.developers.google.com/codelabs/cloud-run-django/index.html?index=..%2F..index#5
"""

import os
import environ

def read_file(filename):
    if not os.path.exists(filename) or os.path.getsize(filename) == 0:
        return ""

    with open(filename, 'r') as f:
        return f.read()

env = environ.Env(
    # Define mappings and defaults for config vars which are to be read from environment

    VAPID_PRIVATE_KEY = (str, ''),
    VAPID_PRIVATE_KEY_FILE = (str, ''),

    SECRET_KEY = (str, ''),
    SECRET_KEY_FILE = (str, ''),

    DEBUG = (bool, False),
    
    SQL_HOST = (str, 'db'),
    SQL_DATABASE = (str, 'ubyssey'),
    SQL_USER = (str, 'root'),

    SQL_PASSWORD = (str, ''),
    SQL_PASSWORD_FILE = (str, ''),

    STATIC_URL = (str, '/static/'),
    MEDIA_URL = (str, '/media/'),
    ADS_TXT_URL = (str, 'https://ubyssey.storage.googleapis.com/ads.txt'),

    # Temporary
    SPECIAL_MESSAGE_AVAILABLE = (bool, False),
)

SITE_ID = 1

# Silence system warnings from third-party packages
# wagtailmenus 4.0.1 still uses deprecated content_panels/settings_panels for snippets
SILENCED_SYSTEM_CHECKS = [
    'wagtailadmin.W002',  # wagtailmenus FlatMenu and MainMenu panel configuration warnings
]

BASE_DIR = environ.Path(__file__) - 3

# Set env variables in development environment
env_file = os.path.join(BASE_DIR, 'tmp/.env')
if os.path.isfile(env_file):
    environ.Env.read_env(env_file)

SECRET_KEY = env('SECRET_KEY') or read_file(env('SECRET_KEY_FILE')) or 'thisisakey'

DEBUG = env('DEBUG')

# Application definition

INSTALLED_APPS = [
    'daphne',

    'ubyssey', # For some reason, using ubyssey.apps.UbysseyConfig breaks static file finding?
    'users',
    'home',
    'archive',
    'authors',
    'article',
    'section',
    'images',
    'videos',
    'ads',
    'specialfeaturelanding',
    'navigation',
    'dashboard',
    'infinitefeed',
    'liveblog',
    'election_results',
    'events',
    'tests_ubyssey',
    'publishing_analytics',
    'content_tracker',
    'topics',
    'join.apps.JoinConfig',

    'newsletter.apps.NewsletterConfig',
    'magazine.apps.MagazineConfig',

    'stove',
    'interviews',
    'wagtail.api.v2',

    'wagtail.contrib.forms',
    'wagtail.contrib.redirects',
    'wagtail.contrib.settings',
    'wagtail.embeds',
    'wagtail.sites',
    'wagtail.users',
    'wagtail.snippets',
    'wagtail.documents',
    'wagtail.images',
    'wagtail.search',
    'wagtail.admin',
    'wagtail',
    'wagtail.contrib.routable_page',
    'wagtail.contrib.sitemaps',
    'wagtail.contrib.styleguide',
    # 'wagtail_headless_preview',

    'taggit',
    'modelcluster',

    'django.contrib.auth',
    'django.contrib.contenttypes',
    'django.contrib.sessions',
    'django.contrib.messages',
    'django.contrib.staticfiles',
    'django.contrib.humanize',
    'django.contrib.sites',
    'django.contrib.sitemaps',

    'rest_framework',
    'rest_framework.authtoken',
    'django_filters',
    'django_user_agents',
    'django.contrib.admin',
    'django_extensions',
    'django_crontab',
    
    'dbtemplates',
    'wagtailmodelchooser',
    'wagtailmenus',
    'wagtailcache',
    'wagtail_color_panel',

    'games',
    'webpush',
]

if DEBUG:
	INSTALLED_APPS += [
		'debug_toolbar'
	]

MIDDLEWARE = [
    # UpdateCacheMiddleware must come first.
    # Ref: https://github.com/coderedcorp/wagtail-cache/blob/main/docs/getting_started/install.rst#1-install
    'wagtailcache.cache.UpdateCacheMiddleware',

    'canonical_domain.middleware.CanonicalDomainMiddleware',
    'django.middleware.gzip.GZipMiddleware',
]

if DEBUG:
    MIDDLEWARE += [
        'debug_toolbar.middleware.DebugToolbarMiddleware',
    ]

MIDDLEWARE += [
    'django.contrib.sessions.middleware.SessionMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
    'django.middleware.security.SecurityMiddleware',
    'wagtail.contrib.redirects.middleware.RedirectMiddleware',

    # FetchFromCacheMiddleware must come last.
    # Ref: https://github.com/coderedcorp/wagtail-cache/blob/main/docs/getting_started/install.rst#1-install
    'wagtailcache.cache.FetchFromCacheMiddleware',
]

ROOT_URLCONF = 'ubyssey.urls'

TEMPLATES = [
    {
        'NAME': 'app_dirs',
        'BACKEND': 'django.template.backends.django.DjangoTemplates',
        'APP_DIRS': False,
        'OPTIONS': {
            'context_processors': [
                'django.template.context_processors.request',
                'django.contrib.auth.context_processors.auth',
                'django.contrib.messages.context_processors.messages',
                'wagtail.contrib.settings.context_processors.settings',
                'wagtailmenus.context_processors.wagtailmenus',
            ],
            'loaders': [
                (
                    'django.template.loaders.cached.Loader',
                    [
                        'django.template.loaders.filesystem.Loader',
                        'django.template.loaders.app_directories.Loader',
                        'dbtemplates.loader.Loader',
                    ],
                ),
            ],
        },
    }
]

# Database
# Ref: https://docs.djangoproject.com/en/4.2/ref/settings/#databases

SQL_PASSWORD = env('SQL_PASSWORD') or read_file(env('SQL_PASSWORD_FILE')) or 'ubyssey'

DATABASES = {
    'default': {
        'ENGINE': 'dj_db_conn_pool.backends.mysql',
        'HOST': env('SQL_HOST'),
        'NAME': env('SQL_DATABASE'),
        'USER': env('SQL_USER'),
        'PASSWORD': SQL_PASSWORD,
        'PORT': '3306',
        "OPTIONS": {
            "charset": "utf8mb4",
            "collation": "utf8mb4_0900_ai_ci",
        },
        'POOL_OPTIONS': {
            'POOL_SIZE': 10,
            'MAX_OVERFLOW': 10,
            'RECYCLE': 24 * 60 * 60
        }
    },
}

DATA_UPLOAD_MAX_NUMBER_FIELDS = 100000

# Substitute a custom user model.
# Ref: https://docs.djangoproject.com/en/4.2/topics/auth/customizing/#auth-custom-user

AUTH_USER_MODEL = 'users.User'

# Password validation
# Ref: https://docs.djangoproject.com/en/4.2/ref/settings/#auth-password-validators

AUTH_PASSWORD_VALIDATORS = [
    {
        'NAME': 'django.contrib.auth.password_validation.MinimumLengthValidator',
        'OPTIONS': {
            'min_length': 9,
        }
    },
    {
        'NAME': 'django.contrib.auth.password_validation.CommonPasswordValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.NumericPasswordValidator',
    },
]

# Static files
# Ref: https://docs.djangoproject.com/en/4.2/howto/static-files/

STATIC_URL = env('STATIC_URL')
STATIC_ROOT = os.path.join(BASE_DIR, 'static')

# File storage
# Ref: https://docs.djangoproject.com/en/4.2/topics/files/

MEDIA_URL = env('MEDIA_URL')

STORAGES = {
    "default": {
        "BACKEND": "django.core.files.storage.FileSystemStorage",
    },
    "staticfiles": {
        "BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage",
    },
}

WEBPUSH_SETTINGS = {
    "VAPID_PUBLIC_KEY": "BPT6TuEGSl5gWC2nii2J-P80tFywt4X7AI9Ijw0q_k4PyS0waE3gfCG8gLPR_z-m7x-G62lcF5MBuK_pAcFhbiY",
    "VAPID_PRIVATE_KEY": env("VAPID_PRIVATE_KEY") or read_file(env("VAPID_PRIVATE_KEY_FILE")),
    "VAPID_ADMIN_EMAIL": "webmaster@ubyssey.ca"
}

GS_LOCATION = None
GS_STORAGE_BUCKET_NAME = None # See documentation https://django-storages.readthedocs.io/en/latest/backends/gcloud.html

# Internationalization
# https://docs.djangoproject.com/en/4.2/topics/i18n/

USE_TZ = True
TIME_ZONE = 'America/Vancouver'

# Wagtail settings
# Ref: https://docs.wagtail.org/en/stable/reference/settings.html

WAGTAIL_SITE_NAME = 'The Ubyssey'
WAGTAILIMAGES_IMAGE_MODEL = 'images.UbysseyImage'
WAGTAILIMAGES_CHOOSER_PAGE_SIZE = 100

WAGTAILADMIN_NOTIFICATION_INCLUDE_SUPERUSERS = False

WAGTAILSEARCH_BACKENDS = {
    'default': {
        'BACKEND': 'wagtail.search.backends.database',
    }
}

# wagtailmenus settings
# Ref: https://wagtailmenus.readthedocs.io/en/stable/settings_reference.html

WAGTAILMENUS_ACTIVE_CLASS = 'current' # used for css in e.g. navigation/header.html
WAGTAILMENUS_ACTIVE_ANCESTOR_CLASS = 'current'

# Django REST framework settings
# Ref: https://www.django-rest-framework.org/api-guide/settings/

REST_FRAMEWORK = {
    'DEFAULT_PERMISSION_CLASSES': (
        'rest_framework.permissions.IsAuthenticatedOrReadOnly',
    ),
    'DEFAULT_AUTHENTICATION_CLASSES': (
        'rest_framework.authentication.TokenAuthentication',
    ),
    'DEFAULT_RENDERER_CLASSES': (
        'rest_framework.renderers.JSONRenderer',
    ),
    'DEFAULT_FILTER_BACKENDS': ['django_filters.rest_framework.DjangoFilterBackend'],
    'DEFAULT_PAGINATION_CLASS': 'rest_framework.pagination.LimitOffsetPagination',
    'UNICODE_JSON': True,
    'PAGE_SIZE': 20,
    'DATETIME_INPUT_FORMATS': ['iso-8601']
}

# Extras - custom settings required by The Ubyssey website

SPECIAL_MESSAGE_AVAILABLE = env('SPECIAL_MESSAGE_AVAILABLE')
ADS_TXT_URL = env('ADS_TXT_URL')
API_URL = '/api/'

# Clear these URLs from the cache each time an article or page is published.
#
# Note: this is a custom setting used in ubyssey/wagtail_hooks.py.
#
CACHE_CLEAR_ON_PUBLISH = [
    '/$',           # Home page
    '/archive/$',   # Archive page
    '/infinitefeed' # Endpoint used to populate infinite scrolling on section pages
]

PHONENUMBER_DB_FORMAT = 'NATIONAL'
PHONENUMBER_DEFAULT_REGION = 'CA'

PASSWORD_RESET_TIMEOUT = 86400

# Model defaults
DEFAULT_AUTO_FIELD='django.db.models.AutoField'

OPENAI_API_KEY = os.getenv('OPENAI_API_SECRET_KEY')

CRONJOBS = [
    ('*/5 * * * *', 'ubyssey.views.main.publish_scheduled'),
    #('*/5 * * * *', 'election_results.services.scheduled_refresh'),
    #('0 */6 * * *', 'events.views.update_events')
]

NOTIFICATION_CRONJOBS = [
    ('0 8 * * *', 'notifications.views.daily_author_digest'),
    ('0 8 * * *', 'notifications.views.daily_editor_digest'),
    ('*/30 * * * *', 'notifications.views.send_deadline_notifications'),
    ('0 10 * * *', 'notifications.views.send_deadline_naggers')
]

CRONJOBS += NOTIFICATION_CRONJOBS

# Daphne
ASGI_APPLICATION = "ubyssey.asgi.application"
# Django channels
CHANNEL_LAYERS = {
    "default": {
        "BACKEND": "channels_redis.core.RedisChannelLayer",
        "CONFIG": {
            "hosts": [("redis", 6379)],
        },
    },
}

LOGIN_URL = "/admin/login/"

REST_FRAMEWORK = {
    'DEFAULT_PARSER_CLASSES': [
        'rest_framework.parsers.JSONParser',
    ]
}

# WAGTAIL_HEADLESS_PREVIEW = {
#     "CLIENT_URLS": {
#         "default": "http://localhost:8000",
#     }
# }
