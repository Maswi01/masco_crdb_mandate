# To use environment variables from .env.production with a Go binary and systemd:
#
# 1. In your systemd service file, set the EnvironmentFile directive to point to the .env.production file.
#    Example:
#    EnvironmentFile=/path/to/your/project/backend/.env.production
#
# 2. For frontend multipage hosting through the backend, set:
#    FRONTEND_DIST_DIR=/path/to/your/project/frontend/dist
#
# 3. Make sure the .env.production file is readable by the user running the service.
#
# 4. Remove any .env.example files to avoid confusion.
#
# If you want me to review or update your systemd service file, please share it here.