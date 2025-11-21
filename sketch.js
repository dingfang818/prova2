// sketch.js — 静态团堆积圆盘 (最终全局半透明背景弹窗/Modal交互完整版)
let table;
let bubbles = [];
let groups = {};
let years = [];
let groupsCenters = {}; 
let groupRadii = {};    
let minY = Infinity, maxY = -Infinity;

// 全局变量来存储国家列表和颜色映射
let countries = []; 
let countryColors = {}; 

// --- 交互状态变量 ---
let focusedGroup = null; 

// --- 力导向参数 ---
const GROUP_CENTER_RADIUS_INITIAL = 150; 
const CLUSTER_PULL = 0.08;              
const CENTER_PULL = 0.0008;             
const GROUP_REPEL = 0.8;                
const DAMPING = 0.95;                   
const PHASE1_ITERATIONS = 1000;         
const PHASE2_ITERATIONS = 1500;         
const BORDER_REPEL = 0.05;              
const GROUP_PADDING = 8;                

// --- 颜色常量 ---
const BG_COLOR = [25, 25, 35]; 
const TEXT_COLOR = [255, 255, 255]; 
const BORDER_CIRCLE_COLOR = [100, 100, 120]; 
const OVERLAY_COLOR = [0, 0, 0, 180]; // 半透明黑色叠加层 (R, G, B, Alpha)
const MODAL_SIZE = 0.8; 

function preload() {
  table = loadTable("dataset-modified (2).csv", "csv", "header");
}

function setup() {
  createCanvas(windowWidth, windowHeight); 
  
  noStroke();
  angleMode(DEGREES);
  textFont('Arial');
  noLoop(); 

  if (!table) {
    console.error("table 未加载 - 请检查文件路径！");
    return;
  }
  
  // 1. 读取 yield 数值，计算 min/max
  for (let r = 0; r < table.getRowCount(); r++) {
    let yVal = parseFloat(table.getString(r, "average_yield"));
    if (!isNaN(yVal)) {
      if (yVal < minY) minY = yVal;
      if (yVal > maxY) maxY = yVal;
    }
  }

  // 2. 识别所有唯一的国家并分配颜色
  let tempCountries = new Set();
  for (let r = 0; r < table.getRowCount(); r++) {
      let countryName = table.getString(r, "country"); 
      if (countryName) {
          tempCountries.add(countryName);
      }
  }
  countries = Array.from(tempCountries).sort(); 
  
  for(let i = 0; i < countries.length; i++) {
      let hue = (i * 137) % 360; 
      countryColors[countries[i]] = hue;
  }
  
  // 3. 构建 bubbles 数据
  bubbles = [];
  groups = {};
  years = [];
  for (let r = 0; r < table.getRowCount(); r++) {
    let yearRaw = table.getString(r, "year");
    let yearStr = yearRaw ? yearRaw.toString() : table.getString(r, 0);
    let yVal = parseFloat(table.getString(r, "average_yield"));
    if (isNaN(yVal)) continue;

    let countryName = table.getString(r, "country"); 
    if (!countryName) continue;

    let sz = map(yVal, minY, maxY, 6, 80);

    let bubble = {
      x: width/2, y: height/2,
      vx: 0, vy: 0,
      r: sz/2, year: yearStr, size: sz,
      country: countryName 
    };
    bubbles.push(bubble);
    if (!groups[yearStr]) {
      groups[yearStr] = [];
      years.push(yearStr);
    }
    groups[yearStr].push(bubble);
  }

  // 4. 团中心初始化
  let bigR = min(width, height) * 0.1;
  for (let y of years) {
    groupsCenters[y] = { 
      x: width/2 + random(-bigR, bigR), 
      y: height/2 + random(-bigR, bigR), 
      vx: 0, vy: 0, year: y
    };
  }

  // 5. 运行两阶段静态定位模拟
  positionBubbles(); 
  
  // 6. 最终计算质心和半径 (供 draw 使用)
  const finalCentroids = calculateCentroids();
  calculateGroupRadii(finalCentroids);
  
  loop(); 
}


// ----------------------------------------------------
// FORCE-DIRECTED SIMULATION & HELPER FUNCTIONS 
// ----------------------------------------------------

function positionBubbles() {
    const centers = years.map(y => groupsCenters[y]);

    // PHASE 1: Inner Tightness and Initial Outer Spacing
    for (let iter = 0; iter < PHASE1_ITERATIONS; iter++) {
        // 1. 团中心排斥力 
        for (let i = 0; i < centers.length; i++) {
            for (let j = i + 1; j < centers.length; j++) {
                let a = centers[i], b = centers[j];
                let dx = b.x - a.x;
                let dy = b.y - a.y;
                let distSq = dx * dx + dy * dy;
                let minDistSq = GROUP_CENTER_RADIUS_INITIAL * GROUP_CENTER_RADIUS_INITIAL; 
                
                if (distSq > 0 && distSq < minDistSq) {
                    let dist = sqrt(distSq);
                    let factor = (GROUP_CENTER_RADIUS_INITIAL - dist) / GROUP_CENTER_RADIUS_INITIAL;
                    let ux = dx / dist;
                    let uy = dy / dist;
                    
                    a.vx -= ux * GROUP_REPEL * factor;
                    a.vy -= uy * GROUP_REPEL * factor;
                    b.vx += ux * GROUP_REPEL * factor;
                    b.vy += uy * GROUP_REPEL * factor;
                }
            }
        }
        
        // 2. 团中心拉向中心和边界约束
        for (let c of centers) {
            let dx = width/2 - c.x;
            let dy = height/2 - c.y;
            c.vx += dx * CENTER_PULL;
            c.vy += dy * CENTER_PULL;
            let distToCenter = sqrt(dx*dx + dy*dy);
            let maxDist = min(width, height) * 0.45;
            if (distToCenter > maxDist) {
                let pullBack = (distToCenter - maxDist) * BORDER_REPEL;
                c.vx += dx / distToCenter * pullBack;
                c.vy += dy / distToCenter * pullBack;
            }
        }
        
        // 3. 更新团中心位置
        for (let c of centers) {
            c.vx *= DAMPING;
            c.vy *= DAMPING;
            c.x += c.vx;
            c.y += c.vy;
        }

        // 4. 气泡定位：拉向中心和碰撞排斥 
        for (let b of bubbles) {
            let center = groupsCenters[b.year];
            let dx = center.x - b.x;
            let dy = center.y - b.y;
            b.vx += dx * CLUSTER_PULL;
            b.vy += dy * CLUSTER_PULL;
        }
        for (let i = 0; i < bubbles.length; i++) {
            for (let j = i + 1; j < bubbles.length; j++) {
                let a = bubbles[i], b = bubbles[j];
                let dx = b.x - a.x;
                let dy = b.y - a.y;
                let dist = sqrt(dx*dx + dy*dy);
                let minDist = a.r + b.r;
                if (dist > 0 && dist < minDist) {
                    let overlap = minDist - dist;
                    let ux = dx / dist;
                    let uy = dy / dist;
                    a.x -= ux * overlap / 2;
                    a.y -= uy * overlap / 2;
                    b.x += ux * overlap / 2;
                    b.y += uy * overlap / 2;
                    a.vx -= ux * 0.1;
                    a.vy -= uy * 0.1;
                    b.vx += ux * 0.1;
                    b.vy += uy * 0.1;
                }
            }
        }
        // 5. 更新气泡位置
        for (let b of bubbles) {
            b.vx *= DAMPING;
            b.vy *= DAMPING;
            b.x += b.vx;
            b.y += b.vy;
            b.x = constrain(b.x, b.r, width - b.r);
            b.y = constrain(b.y, b.r, height - b.r);
        }
    } 
    
    // INTERMEDIATE STEP: 计算精确的质心和半径
    const tempCentroids = calculateCentroids();
    calculateGroupRadii(tempCentroids); 

    for (let y of years) {
        groupsCenters[y].x = tempCentroids[y].x;
        groupsCenters[y].y = tempCentroids[y].y;
        groupsCenters[y].vx = 0;
        groupsCenters[y].vy = 0;
    }
        
    // PHASE 2: Precise Boundary Packing 
    for (let iter = 0; iter < PHASE2_ITERATIONS; iter++) {
            
        // 1. 团中心排斥力: 使用 groupRadii[y] 作为半径
        for (let i = 0; i < centers.length; i++) {
            for (let j = i + 1; j < centers.length; j++) {
                let a = centers[i], b = centers[j];
                let minSeparation = groupRadii[a.year] + groupRadii[b.year]; 
                let minSeparationSq = minSeparation * minSeparation;
                let dx = b.x - a.x;
                let dy = b.y - a.y;
                let distSq = dx * dx + dy * dy;

                if (distSq > 0 && distSq < minSeparationSq) {
                    let dist = sqrt(distSq);
                    let overlap = minSeparation - dist; 
                    let factor = overlap / dist; 
                    let ux = dx / dist;
                    let uy = dy / dist;
                    
                    a.vx -= ux * GROUP_REPEL * factor;
                    a.vy -= uy * GROUP_REPEL * factor;
                    b.vx += ux * GROUP_REPEL * factor;
                    b.vy += uy * GROUP_REPEL * factor;
                }
            }
        }
            
        // 2. Center Pull & Border Constraint 
        for (let c of centers) {
            let dx = width/2 - c.x;
            let dy = height/2 - c.y;
            c.vx += dx * CENTER_PULL; 
            c.vy += dy * CENTER_PULL;
            let distToCenter = sqrt(dx*dx + dy*dy);
            let maxDist = min(width, height) * 0.45;
            if (distToCenter > maxDist) {
                let pullBack = (distToCenter - maxDist) * BORDER_REPEL;
                c.vx += dx / distToCenter * pullBack;
                c.vy += dy / distToCenter * pullBack;
            }
        }

        // 3. 更新团中心位置 并 刚性移动内部气泡
        for (let c of centers) {
            c.vx *= DAMPING; 
            c.vy *= DAMPING;
            let d_x = c.vx; 
            let d_y = c.vy;
            c.x += d_x;
            c.y += d_y;

            for (let b of groups[c.year]) {
                b.x += d_x;
                b.y += d_y;
            }
        }
        
        // 5. 【刚性修正】
        for (let i = 0; i < centers.length; i++) {
            for (let j = i + 1; j < centers.length; j++) {
                let a = centers[i], b = centers[j];
                let minSeparation = groupRadii[a.year] + groupRadii[b.year];
                let dx = b.x - a.x;
                let dy = b.y - a.y;
                let distVal = dist(a.x, a.y, b.x, b.y);

                if (distVal < minSeparation && distVal > 0) {
                    let overlap = minSeparation - distVal;
                    let ux = dx / distVal;
                    let uy = dy / distVal;

                    let moveX = ux * overlap / 2;
                    let moveY = uy * overlap / 2;
                    a.x -= moveX;
                    a.y -= moveY;
                    b.x += moveX;
                    b.y += moveY;

                    for (let bubbleA of groups[a.year]) {
                        bubbleA.x -= moveX;
                        bubbleA.y -= moveY;
                    }
                    for (let bubbleB of groups[b.year]) {
                        bubbleB.x += moveX;
                        bubbleB.y += moveY;
                    }
                }
            }
        }
    } 

    // 【终极强制修正】
    const finalCentroidsCheck = calculateCentroids();
    calculateGroupRadii(finalCentroidsCheck);
    
    for (let y of years) {
        groupsCenters[y].x = finalCentroidsCheck[y].x;
        groupsCenters[y].y = finalCentroidsCheck[y].y;
    }
    
    for (let i = 0; i < 200; i++) {
        let moved = false;
        for (let j = 0; j < centers.length; j++) {
            for (let k = j + 1; k < centers.length; k++) {
                let a = centers[j], b = centers[k];
                let minSeparation = groupRadii[a.year] + groupRadii[b.year];
                let dx = b.x - a.x;
                let dy = b.y - a.y;
                let distVal = dist(a.x, a.y, b.x, b.y);

                if (distVal < minSeparation && distVal > 0) {
                    let overlap = minSeparation - distVal;
                    let ux = dx / distVal;
                    let uy = dy / distVal;
                    let moveX = ux * overlap / 2;
                    let moveY = uy * overlap / 2;
                    a.x -= moveX;
                    a.y -= moveY;
                    b.x += moveX;
                    b.y += moveY;
                    for (let bubbleA of groups[a.year]) {
                        bubbleA.x -= moveX;
                        bubbleA.y -= moveY;
                    }
                    for (let bubbleB of groups[b.year]) {
                        bubbleB.x += moveX;
                        bubbleB.y += moveY;
                    }
                    moved = true;
                }
            }
        }
        if (!moved) break; 
    }
}

function calculateCentroids() {
    let centroids = {};
    for (let year of years) {
        let sumX = 0;
        let sumY = 0;
        let count = 0;
        for (let b of groups[year]) {
            sumX += b.x;
            sumY += b.y;
            count++;
        }
        centroids[year] = {
            x: count > 0 ? sumX / count : groupsCenters[year].x,
            y: count > 0 ? sumY / count : groupsCenters[year].y
        };
    }
    return centroids;
}

function calculateGroupRadii(centroids) {
  groupRadii = {};
  for (let year of years) {
    let center = centroids[year]; 
    let maxDist = 0;
    for (let b of groups[year]) {
      let distToCenter = dist(b.x, b.y, center.x, center.y);
      let edgeDist = distToCenter + b.r; 
      if (edgeDist > maxDist) {
        maxDist = edgeDist;
      }
    }
    groupRadii[year] = maxDist + GROUP_PADDING; 
  }
}

// ----------------------------------------------------
// INTERACTION & DRAWING LOGIC
// ----------------------------------------------------

function mousePressed() {
  const finalCentroids = calculateCentroids();
  let clickedGroup = null;

  // 如果处于弹窗模式，点击任意位置（包括弹窗内部或外部，但排除图例/调试区域）
  // 都退出弹窗模式
  if (focusedGroup) {
      // 简单判断鼠标是否在图例区域，如果是，则不退出
      if (mouseX > 0 && mouseX < 200 && mouseY > 0 && mouseY < 40 + countries.length * 15) {
          return; // 不退出
      }
      focusedGroup = null; 
      return;
  }
  
  // 检查是否点击了任何团
  for (let y of years) {
    let center = finalCentroids[y]; 
    let radius = groupRadii[y];
    
    if (dist(mouseX, mouseY, center.x, center.y) < radius) {
      clickedGroup = y;
      break; 
    }
  }

  // 设置新的焦点
  if (clickedGroup) {
    focusedGroup = clickedGroup;
  } 
  
  loop(); 
}

/**
 * 绘制单个团的函数 (用于主视图和弹窗视图)
 */
function drawGroup(year, offsetX, offsetY, currentScale) {
    const bubblesInGroup = groups[year];
    const currentCentroid = calculateCentroids()[year];

    push();
    translate(offsetX, offsetY);
    scale(currentScale);
    
    // 绘制气泡 (使用径向渐变)
    for (let b of bubblesInGroup) {
        let hue = countryColors[b.country] || 0; 

        // 气泡的相对位置 (以团质心为 (0,0))
        let relativeX = b.x - currentCentroid.x;
        let relativeY = b.y - currentCentroid.y;

        // 创建径向渐变
        let gradient = drawingContext.createRadialGradient(
            relativeX, relativeY, b.r * 0.1, 
            relativeX, relativeY, b.r        
        );
        
        gradient.addColorStop(0, `hsla(${hue}, 70%, 55%, 0.9)`);
        gradient.addColorStop(1, `hsla(${hue}, 70%, 55%, 0)`); 
        
        drawingContext.fillStyle = gradient;
        drawingContext.beginPath();
        drawingContext.arc(relativeX, relativeY, b.r, 0, TWO_PI);
        drawingContext.fill();
    }
    
    // 绘制年份文字标签 (在中心上方)
    fill(TEXT_COLOR); 
    textSize(24 / currentScale); 
    textAlign(CENTER, CENTER);
    text(`YEAR: ${year}`, 0, -groupRadii[year] - (20 / currentScale)); 
    
    // 绘制边界圆 
    noFill();
    stroke(TEXT_COLOR); 
    strokeWeight(2 / currentScale); 
    circle(0, 0, groupRadii[year] * 2);
    noStroke();

    pop();
}

function draw() {
    background(BG_COLOR); 
    const finalCentroids = calculateCentroids(); 
    
    // ------------------------------------
    // B. 主视图：绘制所有圆团 (Context)
    // ------------------------------------
    
    // 绘制参考大圆 (可选)
    noFill();
    stroke(BORDER_CIRCLE_COLOR); 
    strokeWeight(1); 
    circle(width/2, height/2, min(width, height) * 0.9);
    noStroke();

    for (let y of years) {
        let center = finalCentroids[y]; 
        
        // 绘制气泡 (直接绘制)
        for (let b of groups[y]) {
            let hue = countryColors[b.country] || 0; 
            let gradient = drawingContext.createRadialGradient(b.x, b.y, b.r * 0.1, b.x, b.y, b.r);
            gradient.addColorStop(0, `hsla(${hue}, 70%, 55%, 0.9)`);
            gradient.addColorStop(1, `hsla(${hue}, 70%, 55%, 0)`); 
            drawingContext.fillStyle = gradient;
            drawingContext.beginPath();
            drawingContext.arc(b.x, b.y, b.r, 0, TWO_PI);
            drawingContext.fill();
        }

        // 绘制边界圆圈
        noFill();
        stroke(BORDER_CIRCLE_COLOR); 
        strokeWeight(2); 
        circle(center.x, center.y, groupRadii[y] * 2); 
        
        // 绘制年份文字标签
        fill(TEXT_COLOR); 
        textSize(14); 
        textAlign(CENTER, CENTER);
        text(y, center.x, center.y);
    }

    // ------------------------------------
    // C. 弹窗视图：绘制放大的单个圆团 (Focus Modal)
    // ------------------------------------

    if (focusedGroup) {
        // 1. 绘制覆盖整个画布的半透明层 (暗化背景)
        noStroke();
        fill(OVERLAY_COLOR); // 半透明黑色
        rect(0, 0, width, height); // 覆盖整个画布

        const year = focusedGroup;
        const radius = groupRadii[year];
        const modalW = width * MODAL_SIZE;
        const modalH = height * MODAL_SIZE;
        const modalX = width / 2;
        const modalY = height / 2;
        
        // 2. 计算缩放和平移参数
        const maxRadius = min(modalW, modalH) * 0.4;
        const scaleFactor = maxRadius / radius;
        
        // 3. 绘制放大的圆团 (中心在 modalX, modalY)
        drawGroup(year, modalX, modalY, scaleFactor);
        
        // 4. 绘制退出提示
        fill(TEXT_COLOR);
        textSize(16);
        textAlign(CENTER, BOTTOM);
        text("点击任意位置退出放大视图", width/2, height - 20);
    }
    
    // ------------------------------------
    // A. 绘制前景图例和调试信息 (始终在最顶层)
    // ------------------------------------
    fill(TEXT_COLOR); 
    textSize(12);
    textAlign(LEFT, TOP);
    let statusText = `气泡数量: ${bubbles.length} | 焦点年份: ${focusedGroup || '无'} (点击任意团放大)`;
    text(statusText, 10, 10);
    
    // 绘制图例
    let legendY = 40;
    textSize(10);
    textAlign(LEFT, TOP);
    colorMode(HSL, 360, 100, 100, 1); 
    for (let i = 0; i < countries.length; i++) {
        let country = countries[i];
        let hue = countryColors[country];
        fill(hue, 70, 55, 1);
        rect(10, legendY + i*15, 10, 10);
        fill(TEXT_COLOR); 
        text(country, 25, legendY + i*15 + 1);
    }
    colorMode(RGB, 255); 
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
  setup(); 
}