# hiddify-core is not in the image: compose mounts the server's own /usr/local/bin/hiddify-core (README.md).
FROM python:3.13-slim
COPY egress.py /egress.py
CMD ["python", "-u", "/egress.py"]
