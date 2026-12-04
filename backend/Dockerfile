FROM python:3.12-slim
WORKDIR /app
COPY backend/requirements*.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/ .
EXPOSE 5000
# k6 40~60 VU 부하 테스트에서 threads=4일 때 'WARNING:waitress.queue:Task queue depth is 11' 대기열 병목이 관측되어
# PostgreSQL 커넥션 풀(pool_size=8)과 정렬해 threads=8로 증설합니다.
CMD ["python", "-c", "from waitress import serve; from ecolephant import create_app; serve(create_app(), host='0.0.0.0', port=5000, threads=8)"]
