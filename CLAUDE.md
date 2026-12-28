# 修改文件注意

修改文件会导致文件锁问题，引发DEV服务器闪退的情况，这里必须注意！！！
**修改文件必须避免如下导致dev闪退的情况：**

```log
Error: EBUSY: resource busy or locked, watch 'E:\code\modify\folia-major\src\components\docked-player\.DockedPlayerBar.tsx.18852.f29ebd34-7a2d-4137-a5b6-55d4bfc15219.tmpdir\DockedPlayerBar.tsx.tmp'
```

# CLAUDE.md

开始工作前先读 `AGENTS.md`，项目规则都在那里。
