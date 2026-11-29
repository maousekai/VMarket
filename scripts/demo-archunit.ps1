# Demo 2 (phan 3): kiem thu tuan thu kien truc Order Service bang ArchUnit
#   powershell -ExecutionPolicy Bypass -File scripts\demo-archunit.ps1          -> chay test, ky vong 6/6 xanh
#   powershell -ExecutionPolicy Bypass -File scripts\demo-archunit.ps1 -ViPham  -> them tam controller goi thang repository, ky vong do, roi tu xoa
param([switch]$ViPham)

$root = Split-Path -Parent $PSScriptRoot
$services = Join-Path $root 'services'
$demoFile = Join-Path $services 'order-service\src\main\java\com\vmarket\order\controller\DemoViPhamController.java'

if ($ViPham) {
    $source = @'
package com.vmarket.order.controller;

import com.vmarket.order.repository.OrderRepository;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

// File tam cho Demo 2: controller goi thang repository, bo qua tang service.
@RestController
public class DemoViPhamController {
	private final OrderRepository orderRepository;

	public DemoViPhamController(OrderRepository orderRepository) {
		this.orderRepository = orderRepository;
	}

	@GetMapping("/demo/count")
	public long count() {
		return orderRepository.count();
	}
}
'@
    # UTF-8 khong BOM: javac khong chap nhan ky tu BOM o dau file
    [System.IO.File]::WriteAllText($demoFile, $source, (New-Object System.Text.UTF8Encoding $false))
    Write-Host '>> Da them tam DemoViPhamController (controller -> OrderRepository)' -ForegroundColor Yellow
}

try {
    Push-Location $services
    & .\mvnw.cmd -pl order-service test '-Dtest=ArchitectureConformanceTest' 2>&1 |
        Select-String -Pattern 'Tests run:|BUILD|DemoViPham' |
        ForEach-Object { $_.Line } |
        Select-Object -Unique
}
finally {
    Pop-Location
    if (Test-Path $demoFile) {
        Remove-Item $demoFile
        Write-Host '>> Da xoa file tam, ma nguon tro lai nhu cu' -ForegroundColor Yellow
    }
}
