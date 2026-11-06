import os

# Tests log in many times from one client; relax the login rate limit for the test process only.
os.environ.setdefault("LL_RATE_LOGIN", "10000")
os.environ.setdefault("LL_RATE_DEFAULT", "100000")
