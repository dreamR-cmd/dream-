---
title: 用 Docker Compose 部署一个全栈项目
date: 2026-11-05
tags: [Docker, 运维, 部署]
summary: 从零把 Vue 前端 + Spring Boot 后端 + MySQL + Redis 打包成一套 compose 编排，含 Nginx 反代、数据持久化和环境变量管理。
---

## 目标结构

最终在一台 2C4G 的机器上跑起整套服务，对外只暴露 80 端口：

```text
deploy/
├── docker-compose.yml
├── .env
├── nginx/
│   └── default.conf
└── data/
    ├── mysql/
    └── redis/
```

## 前端：多阶段构建

前端产物是静态文件，不需要 Node 运行时。多阶段构建能把镜像从 1GB 压到 30MB：

```dockerfile
# web/Dockerfile
FROM node:20-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx/default.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
```

## 后端：分层镜像 + JVM 参数

```dockerfile
FROM maven:3.9-eclipse-temurin-17 AS build
WORKDIR /app
COPY pom.xml .
RUN mvn -B dependency:go-offline
COPY src ./src
RUN mvn -B clean package -DskipTests

FROM eclipse-temurin:17-jre-alpine
WORKDIR /app
COPY --from=build /app/target/*.jar app.jar
ENTRYPOINT ["sh", "-c", "java $JAVA_OPTS -jar app.jar"]
```

把 `mvn` 的依赖下载和源码拷贝拆成两层，只要 `pom.xml` 不变，改代码时就能命中缓存，构建时间从 3 分钟降到 20 秒。

## 一份能跑起来的 compose

```yaml
services:
  mysql:
    image: mysql:8.0
    environment:
      MYSQL_ROOT_PASSWORD: ${MYSQL_ROOT_PASSWORD}
      MYSQL_DATABASE: ${MYSQL_DATABASE}
    volumes:
      - ./data/mysql:/var/lib/mysql
      - ./initdb:/docker-entrypoint-initdb.d
    command: --character-set-server=utf8mb4 --collation-server=utf8mb4_unicode_ci
    healthcheck:
      test: ["CMD", "mysqladmin", "ping", "-h", "localhost"]
      interval: 10s
      retries: 5
    restart: unless-stopped

  redis:
    image: redis:7-alpine
    command: redis-server --appendonly yes --requirepass ${REDIS_PASSWORD}
    volumes:
      - ./data/redis:/data
    restart: unless-stopped

  api:
    build: ./server
    environment:
      SPRING_PROFILES_ACTIVE: prod
      SPRING_DATASOURCE_URL: jdbc:mysql://mysql:3306/${MYSQL_DATABASE}
      SPRING_DATASOURCE_USERNAME: root
      SPRING_DATASOURCE_PASSWORD: ${MYSQL_ROOT_PASSWORD}
      JAVA_OPTS: -Xms256m -Xmx512m
    depends_on:
      mysql:
        condition: service_healthy
      redis:
        condition: service_started
    restart: unless-stopped

  web:
    build: ./web
    ports:
      - "80:80"
    depends_on:
      - api
    restart: unless-stopped
```

注意 `depends_on` 配合 `condition: service_healthy`：单纯写 `depends_on` 只保证容器启动顺序，不保证 MySQL 真的能连。

## Nginx：一次解决跨域和刷新 404

```nginx
server {
    listen 80;
    server_name blog.example.com;

    location / {
        root /usr/share/nginx/html;
        index index.html;
        try_files $uri $uri/ /index.html;
    }

    location /api/ {
        proxy_pass http://api:8080/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_read_timeout 60s;
    }

    gzip on;
    gzip_types text/css application/javascript application/json image/svg+xml;
    gzip_min_length 1k;
}
```

`try_files` 那行是 SPA 的关键，否则用户刷新 `/post/123` 会拿到 404。前后端同域之后，跨域问题自然消失，也不需要再配 CORS。

## 环境变量不要写进 compose

```
# .env
MYSQL_ROOT_PASSWORD=change_me
MYSQL_DATABASE=blog
REDIS_PASSWORD=change_me_too
```

`.env` 加入 `.gitignore`，服务器上手工维护。把密码硬编码进 `docker-compose.yml` 再推到仓库，是最常见的泄露方式之一。

## 几个踩过的坑

**容器内时区不对。** JVM 默认 UTC，导致写入的时间比北京时间少 8 小时。解决：

```yaml
environment:
  TZ: Asia/Shanghai
```

**内存不够被 OOM Killer 干掉。** 2G 内存的机器上，MySQL 默认 buffer pool 加 JVM 很容易一起爆掉。给服务加 `deploy.resources.limits.memory`，并把 `MYSQL_INNODB_BUFFER_POOL_SIZE` 调到 256M。

**日志吃掉磁盘。** 默认 json-file 驱动不会自动清理：

```yaml
logging:
  driver: json-file
  options:
    max-size: "10m"
    max-file: "3"
```

**数据卷权限。** MySQL 容器内是 mysql 用户，宿主机目录如果属于 root，启动会报 `Permission denied`。首次启动前 `chown -R 999:999 ./data/mysql`。

## 日常运维命令

```bash
docker compose up -d --build      # 重新构建并后台启动
docker compose ps                 # 查看状态
docker compose logs -f api        # 跟踪日志
docker compose exec mysql mysql -uroot -p
docker compose down               # 停止并移除容器（不删数据卷）
```

## 小结

Compose 的价值在于把「部署步骤」变成「一份可版本管理的声明」。真正的难点从来不是写 yaml，而是那些隐性的边界：健康检查、时区、内存、日志轮转、数据权限。把这些提前处理掉，一次部署之后就不用再半夜起来救火。
