const real = Date.now.bind(Date); const off = Date.UTC(2026, 11, 21, 12, 0, 5) - real(); Date.now = () => real() + off;
