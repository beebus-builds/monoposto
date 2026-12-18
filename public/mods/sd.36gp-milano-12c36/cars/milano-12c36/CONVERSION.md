# Milano 12c/36: converted from Speed Dreams

- Source: https://forge.a-lec.org/speed-dreams/36gp-milano-12c36/src/commit/fa6778cb55ff455c9782f4e320354debc82c20fb
- Authors: Andrew Sumner
- Licence: Free Art License 1.3, GNU GPL 2.0 or later
- Physics: a patch on the `f1-2007` model (chosen with --base).
- Sound: its own engine sample (36gp-milano-12c36.wav), resampled to Speed Dreams' pitch at each rpm of the bank (rpm scale 1.6: the sample's own pitch at 3581 rpm), at Speed Dreams' loudness on and off throttle

## Aero

Speed Dreams' downforce at rest height (N per (m/s)²): front 0.091, rear 0.070; drag 0.412.
Driven in the game's simulation after the fit: front 0.075, rear 0.081; drag 0.395.

## Driven headless

- Top speed 310 km/h, 0–100 km/h in 5.0 s, stopping from 100 km/h in 53.5 m.


## Mapping

| Speed Dreams | Profile | Value |
| --- | --- | --- |
| Car/mass | `config.chassis.totalMassKg` | 755 |
| Car/front-rear weight repartition | `config.chassis.frontWeightFraction` | 0.565 |
| Front Axle/xpos − Rear Axle/xpos | `config.chassis.wheelbase` | 2.96 |
| Front Left − Front Right Wheel/ypos | `config.chassis.trackWidthFront` | 1.53 |
| Rear Left − Rear Right Wheel/ypos | `config.chassis.trackWidthRear` | 1.54 |
| Car/GC height + ride heights (weighted by the front share) | `config.chassis.cgHeight` | 0.535 |
| Car/mass, mass repartition coefficient, body length/width/height (simuv5's box) | `config.chassis.inertia` | {"roll":110.77,"pitch":596.42,"yaw":639.3} |
| Front wheels/mass | `config.chassis.unsprungMassFront` | 25.5 |
| Rear wheels/mass | `config.chassis.unsprungMassRear` | 28.9 |
| Front wheels/inertia + Front Axle/inertia ÷ 2 | `config.chassis.wheelInertiaFront` | 1.4828 |
| Rear wheels/inertia + Rear Axle/inertia ÷ 2 | `config.chassis.wheelInertiaRear` | 2.154 |
| Steer/steer lock | `config.chassis.maxRoadWheelDeg` | 25 |
| Front wheels/camber (the garage's range, to hold it) | `frontCamberRange` | [-3.5,1] |
| Rear wheels/camber (the garage's range, to hold it) | `rearCamberRange` | [-3,0] |
| Engine/data points (rpm, Tq): crank power = Tq × ω | `config.engine.powerCurve` | [18 points] |
| Engine/tickover | `config.engine.idleRpm` | 1125 |
| Engine/inertia | `config.engine.inertia` | 0.25 |
| Engine/brake linear coefficient × ω + brake coefficient × max torque | `config.engine.coastCurve` | [[0,0],[1400,41.256],[2800,49.466],[4200,57.676],[5600,65.886],[7000,74.096]] |
| Engine/turbo (the telemetry's boost; the torque curve already holds it) | `turbo` | false |
| Engine/fuel cons factor (at peak power) | `fuelLPerS1000Rpm` | 0.011175 |
| Gearbox/gears/1…n/ratio | `config.gearbox.ratios` | [2,1.37,1.14,0.9] |
| Gearbox/gears/r/ratio | `config.gearbox.reverse` | 2 |
| Rear Differential/ratio | `config.gearbox.finalDrive` | 3.33 |
| Gearbox/gears/*/efficiency × the differential's efficiency | `config.gearbox.efficiency` | 0.90031 |
| Gearbox/shift time | `config.gearbox.shiftTimeS` | 0.5 |
| Gearbox/shift time | `config.gearbox.downshiftTimeS` | 0.5 |
| Gearbox/shift time (no drive through a change) | `config.gearbox.shiftTorqueFraction` | 0 |
| Engine/revs limiter | `config.gearbox.gears.redline_rpm` | 7000 |
| Engine/data points, Gearbox/gears (where the next gear pulls harder) | `config.gearbox.gears.upshift_rpm` | 6841.7 |
| the up-shift point × the mean gear step | `config.gearbox.gears.downshift_rpm` | 4942.8 |
| Engine/revs limiter (the base's share of it) | `config.gearbox.gears.brake_downshift_rpm` | 6631.6 |
| Engine/revs limiter, tickover (the base's bite as a share) | `config.clutch.biteRpm` | 1657.9 |
| Engine/revs limiter, tickover (the base's lock as a share) | `config.clutch.lockRpm` | 2063.2 |
| Engine/revs limiter (the base's launch as a share) | `config.clutch.launchRpm` | 2578.9 |
| Engine/data points (1.5 × its maximum torque) | `config.clutch.maxTorqueNm` | 799.5 |
| Rear Differential/type FREE, max slip bias | `config.differential.settings.power` | 0 |
| Rear Differential/type FREE, coast max slip bias | `config.differential.settings.coast` | 0 |
| Rear Differential/type FREE | `config.differential.settings.preload` | 0 |
| Brake System/max pressure × (disk diameter / 2 × piston area × mu) of a front and a rear wheel | `config.brakes.maxTorqueNm` | 1123.6 |
| Brake System/front-rear brake repartition and the discs (front wheel's share) | `config.brakes.front_bias` | 0.70833 |
| Front wheels/rim diameter, tire width, tire height-width ratio | `config.tyreCompounds.PhysicsTyreCompound_F1_SuperSoft.front` | {"width":0.155,"radius":0.3681,"rimRadius":0.2286} |
| Rear wheels/rim diameter, tire width, tire height-width ratio | `config.tyreCompounds.PhysicsTyreCompound_F1_SuperSoft.rear` | {"width":0.175,"radius":0.4141,"rimRadius":0.2286} |
| Wheels/mu × load factor (operating load, load factor min/max) | `config.tyreCompounds.PhysicsTyreCompound_F1_SuperSoft.modelData.dyCurve` | [13 points] |
| Wheels/mu × load factor (the same both ways in Speed Dreams) | `config.tyreCompounds.PhysicsTyreCompound_F1_SuperSoft.modelData.dxCurve` | [13 points] |
| Front wheels/stiffness, dynamic friction, elasticity factor (the magic formula's peak) | `config.tyreCompounds.PhysicsTyreCompound_F1_SuperSoft.modelData.friction_limit_angle` | 15.697 |
| Front wheels/stiffness, dynamic friction, elasticity factor (the same peak slip both ways) | `config.tyreCompounds.PhysicsTyreCompound_F1_SuperSoft.modelData.slip_ratio_limit` | 0.27055 |
| the same peak slip both ways | `config.tyreCompounds.PhysicsTyreCompound_F1_SuperSoft.modelData.longStiffnessMult` | 1.0387 |
| Speed Dreams' peak slip doesn't move with load | `config.tyreCompounds.PhysicsTyreCompound_F1_SuperSoft.modelData.peakSlipLoadGain` | 0 |
| Front wheels/dynamic friction | `config.tyreCompounds.PhysicsTyreCompound_F1_SuperSoft.modelData.use_slip_falloff` | true |
| Front wheels/dynamic friction (the sliding force over the peak) | `config.tyreCompounds.PhysicsTyreCompound_F1_SuperSoft.modelData.falloff_level` | 0.74 |
| Front wheels/stiffness, dynamic friction, elasticity factor (the curve at twice the peak) | `config.tyreCompounds.PhysicsTyreCompound_F1_SuperSoft.modelData.falloff_slope` | 0.45924 |
| Front wheels/stiffness (the slope at no slip) | `config.tyreCompounds.PhysicsTyreCompound_F1_SuperSoft.modelData.curveFullness` | 0.59252 |
| Wheels/mu (rear) × load factor | `config.tyreCompounds.PhysicsTyreCompound_F1_SuperSoft.rearOverride.modelData.dyCurve` | [13 points] |
| Wheels/mu (rear) × load factor | `config.tyreCompounds.PhysicsTyreCompound_F1_SuperSoft.rearOverride.modelData.dxCurve` | [13 points] |
| Rear wheels/stiffness, dynamic friction, elasticity factor | `config.tyreCompounds.PhysicsTyreCompound_F1_SuperSoft.rearOverride.modelData.friction_limit_angle` | 16.37 |
| Speed Dreams' peak slip doesn't move with load | `config.tyreCompounds.PhysicsTyreCompound_F1_SuperSoft.rearOverride.modelData.peakSlipLoadGain` | 0 |
| Rear wheels/stiffness, dynamic friction, elasticity factor | `config.tyreCompounds.PhysicsTyreCompound_F1_SuperSoft.rearOverride.modelData.slip_ratio_limit` | 0.28185 |
| Front wheels/rim diameter, tire width, tire height-width ratio | `config.tyreCompounds.PhysicsTyreCompound_F1_Soft.front` | {"width":0.155,"radius":0.3681,"rimRadius":0.2286} |
| Rear wheels/rim diameter, tire width, tire height-width ratio | `config.tyreCompounds.PhysicsTyreCompound_F1_Soft.rear` | {"width":0.175,"radius":0.4141,"rimRadius":0.2286} |
| Wheels/mu × load factor (operating load, load factor min/max) | `config.tyreCompounds.PhysicsTyreCompound_F1_Soft.modelData.dyCurve` | [13 points] |
| Wheels/mu × load factor (the same both ways in Speed Dreams) | `config.tyreCompounds.PhysicsTyreCompound_F1_Soft.modelData.dxCurve` | [13 points] |
| Front wheels/stiffness, dynamic friction, elasticity factor (the magic formula's peak) | `config.tyreCompounds.PhysicsTyreCompound_F1_Soft.modelData.friction_limit_angle` | 15.697 |
| Front wheels/stiffness, dynamic friction, elasticity factor (the same peak slip both ways) | `config.tyreCompounds.PhysicsTyreCompound_F1_Soft.modelData.slip_ratio_limit` | 0.27055 |
| the same peak slip both ways | `config.tyreCompounds.PhysicsTyreCompound_F1_Soft.modelData.longStiffnessMult` | 1.0387 |
| Speed Dreams' peak slip doesn't move with load | `config.tyreCompounds.PhysicsTyreCompound_F1_Soft.modelData.peakSlipLoadGain` | 0 |
| Front wheels/dynamic friction | `config.tyreCompounds.PhysicsTyreCompound_F1_Soft.modelData.use_slip_falloff` | true |
| Front wheels/dynamic friction (the sliding force over the peak) | `config.tyreCompounds.PhysicsTyreCompound_F1_Soft.modelData.falloff_level` | 0.74 |
| Front wheels/stiffness, dynamic friction, elasticity factor (the curve at twice the peak) | `config.tyreCompounds.PhysicsTyreCompound_F1_Soft.modelData.falloff_slope` | 0.45924 |
| Front wheels/stiffness (the slope at no slip) | `config.tyreCompounds.PhysicsTyreCompound_F1_Soft.modelData.curveFullness` | 0.59252 |
| Wheels/mu (rear) × load factor | `config.tyreCompounds.PhysicsTyreCompound_F1_Soft.rearOverride.modelData.dyCurve` | [13 points] |
| Wheels/mu (rear) × load factor | `config.tyreCompounds.PhysicsTyreCompound_F1_Soft.rearOverride.modelData.dxCurve` | [13 points] |
| Rear wheels/stiffness, dynamic friction, elasticity factor | `config.tyreCompounds.PhysicsTyreCompound_F1_Soft.rearOverride.modelData.friction_limit_angle` | 16.37 |
| Speed Dreams' peak slip doesn't move with load | `config.tyreCompounds.PhysicsTyreCompound_F1_Soft.rearOverride.modelData.peakSlipLoadGain` | 0 |
| Rear wheels/stiffness, dynamic friction, elasticity factor | `config.tyreCompounds.PhysicsTyreCompound_F1_Soft.rearOverride.modelData.slip_ratio_limit` | 0.28185 |
| Front wheels/rim diameter, tire width, tire height-width ratio | `config.tyreCompounds.PhysicsTyreCompound_F1_Medium.front` | {"width":0.155,"radius":0.3681,"rimRadius":0.2286} |
| Rear wheels/rim diameter, tire width, tire height-width ratio | `config.tyreCompounds.PhysicsTyreCompound_F1_Medium.rear` | {"width":0.175,"radius":0.4141,"rimRadius":0.2286} |
| Wheels/mu × load factor (operating load, load factor min/max) | `config.tyreCompounds.PhysicsTyreCompound_F1_Medium.modelData.dyCurve` | [13 points] |
| Wheels/mu × load factor (the same both ways in Speed Dreams) | `config.tyreCompounds.PhysicsTyreCompound_F1_Medium.modelData.dxCurve` | [13 points] |
| Front wheels/stiffness, dynamic friction, elasticity factor (the magic formula's peak) | `config.tyreCompounds.PhysicsTyreCompound_F1_Medium.modelData.friction_limit_angle` | 15.697 |
| Front wheels/stiffness, dynamic friction, elasticity factor (the same peak slip both ways) | `config.tyreCompounds.PhysicsTyreCompound_F1_Medium.modelData.slip_ratio_limit` | 0.27055 |
| the same peak slip both ways | `config.tyreCompounds.PhysicsTyreCompound_F1_Medium.modelData.longStiffnessMult` | 1.0387 |
| Speed Dreams' peak slip doesn't move with load | `config.tyreCompounds.PhysicsTyreCompound_F1_Medium.modelData.peakSlipLoadGain` | 0 |
| Front wheels/dynamic friction | `config.tyreCompounds.PhysicsTyreCompound_F1_Medium.modelData.use_slip_falloff` | true |
| Front wheels/dynamic friction (the sliding force over the peak) | `config.tyreCompounds.PhysicsTyreCompound_F1_Medium.modelData.falloff_level` | 0.74 |
| Front wheels/stiffness, dynamic friction, elasticity factor (the curve at twice the peak) | `config.tyreCompounds.PhysicsTyreCompound_F1_Medium.modelData.falloff_slope` | 0.45924 |
| Front wheels/stiffness (the slope at no slip) | `config.tyreCompounds.PhysicsTyreCompound_F1_Medium.modelData.curveFullness` | 0.59252 |
| Wheels/mu (rear) × load factor | `config.tyreCompounds.PhysicsTyreCompound_F1_Medium.rearOverride.modelData.dyCurve` | [13 points] |
| Wheels/mu (rear) × load factor | `config.tyreCompounds.PhysicsTyreCompound_F1_Medium.rearOverride.modelData.dxCurve` | [13 points] |
| Rear wheels/stiffness, dynamic friction, elasticity factor | `config.tyreCompounds.PhysicsTyreCompound_F1_Medium.rearOverride.modelData.friction_limit_angle` | 16.37 |
| Speed Dreams' peak slip doesn't move with load | `config.tyreCompounds.PhysicsTyreCompound_F1_Medium.rearOverride.modelData.peakSlipLoadGain` | 0 |
| Rear wheels/stiffness, dynamic friction, elasticity factor | `config.tyreCompounds.PhysicsTyreCompound_F1_Medium.rearOverride.modelData.slip_ratio_limit` | 0.28185 |
| Front wheels/rim diameter, tire width, tire height-width ratio | `config.tyreCompounds.PhysicsTyreCompound_F1_Hard.front` | {"width":0.155,"radius":0.3681,"rimRadius":0.2286} |
| Rear wheels/rim diameter, tire width, tire height-width ratio | `config.tyreCompounds.PhysicsTyreCompound_F1_Hard.rear` | {"width":0.175,"radius":0.4141,"rimRadius":0.2286} |
| Wheels/mu × load factor (operating load, load factor min/max) | `config.tyreCompounds.PhysicsTyreCompound_F1_Hard.modelData.dyCurve` | [13 points] |
| Wheels/mu × load factor (the same both ways in Speed Dreams) | `config.tyreCompounds.PhysicsTyreCompound_F1_Hard.modelData.dxCurve` | [13 points] |
| Front wheels/stiffness, dynamic friction, elasticity factor (the magic formula's peak) | `config.tyreCompounds.PhysicsTyreCompound_F1_Hard.modelData.friction_limit_angle` | 15.697 |
| Front wheels/stiffness, dynamic friction, elasticity factor (the same peak slip both ways) | `config.tyreCompounds.PhysicsTyreCompound_F1_Hard.modelData.slip_ratio_limit` | 0.27055 |
| the same peak slip both ways | `config.tyreCompounds.PhysicsTyreCompound_F1_Hard.modelData.longStiffnessMult` | 1.0387 |
| Speed Dreams' peak slip doesn't move with load | `config.tyreCompounds.PhysicsTyreCompound_F1_Hard.modelData.peakSlipLoadGain` | 0 |
| Front wheels/dynamic friction | `config.tyreCompounds.PhysicsTyreCompound_F1_Hard.modelData.use_slip_falloff` | true |
| Front wheels/dynamic friction (the sliding force over the peak) | `config.tyreCompounds.PhysicsTyreCompound_F1_Hard.modelData.falloff_level` | 0.74 |
| Front wheels/stiffness, dynamic friction, elasticity factor (the curve at twice the peak) | `config.tyreCompounds.PhysicsTyreCompound_F1_Hard.modelData.falloff_slope` | 0.45924 |
| Front wheels/stiffness (the slope at no slip) | `config.tyreCompounds.PhysicsTyreCompound_F1_Hard.modelData.curveFullness` | 0.59252 |
| Wheels/mu (rear) × load factor | `config.tyreCompounds.PhysicsTyreCompound_F1_Hard.rearOverride.modelData.dyCurve` | [13 points] |
| Wheels/mu (rear) × load factor | `config.tyreCompounds.PhysicsTyreCompound_F1_Hard.rearOverride.modelData.dxCurve` | [13 points] |
| Rear wheels/stiffness, dynamic friction, elasticity factor | `config.tyreCompounds.PhysicsTyreCompound_F1_Hard.rearOverride.modelData.friction_limit_angle` | 16.37 |
| Speed Dreams' peak slip doesn't move with load | `config.tyreCompounds.PhysicsTyreCompound_F1_Hard.rearOverride.modelData.peakSlipLoadGain` | 0 |
| Rear wheels/stiffness, dynamic friction, elasticity factor | `config.tyreCompounds.PhysicsTyreCompound_F1_Hard.rearOverride.modelData.slip_ratio_limit` | 0.28185 |
| Front wheels/rim diameter, tire width, tire height-width ratio | `config.tyreCompounds.PhysicsTyreCompound_F1_Intermediate.front` | {"width":0.155,"radius":0.3681,"rimRadius":0.2286} |
| Rear wheels/rim diameter, tire width, tire height-width ratio | `config.tyreCompounds.PhysicsTyreCompound_F1_Intermediate.rear` | {"width":0.175,"radius":0.4141,"rimRadius":0.2286} |
| Wheels/mu × load factor (operating load, load factor min/max) | `config.tyreCompounds.PhysicsTyreCompound_F1_Intermediate.modelData.dyCurve` | [13 points] |
| Wheels/mu × load factor (the same both ways in Speed Dreams) | `config.tyreCompounds.PhysicsTyreCompound_F1_Intermediate.modelData.dxCurve` | [13 points] |
| Front wheels/stiffness, dynamic friction, elasticity factor (the magic formula's peak) | `config.tyreCompounds.PhysicsTyreCompound_F1_Intermediate.modelData.friction_limit_angle` | 15.697 |
| Front wheels/stiffness, dynamic friction, elasticity factor (the same peak slip both ways) | `config.tyreCompounds.PhysicsTyreCompound_F1_Intermediate.modelData.slip_ratio_limit` | 0.27055 |
| the same peak slip both ways | `config.tyreCompounds.PhysicsTyreCompound_F1_Intermediate.modelData.longStiffnessMult` | 1.0387 |
| Speed Dreams' peak slip doesn't move with load | `config.tyreCompounds.PhysicsTyreCompound_F1_Intermediate.modelData.peakSlipLoadGain` | 0 |
| Front wheels/dynamic friction | `config.tyreCompounds.PhysicsTyreCompound_F1_Intermediate.modelData.use_slip_falloff` | true |
| Front wheels/dynamic friction (the sliding force over the peak) | `config.tyreCompounds.PhysicsTyreCompound_F1_Intermediate.modelData.falloff_level` | 0.74 |
| Front wheels/stiffness, dynamic friction, elasticity factor (the curve at twice the peak) | `config.tyreCompounds.PhysicsTyreCompound_F1_Intermediate.modelData.falloff_slope` | 0.45924 |
| Front wheels/stiffness (the slope at no slip) | `config.tyreCompounds.PhysicsTyreCompound_F1_Intermediate.modelData.curveFullness` | 0.59252 |
| Wheels/mu (rear) × load factor | `config.tyreCompounds.PhysicsTyreCompound_F1_Intermediate.rearOverride.modelData.dyCurve` | [13 points] |
| Wheels/mu (rear) × load factor | `config.tyreCompounds.PhysicsTyreCompound_F1_Intermediate.rearOverride.modelData.dxCurve` | [13 points] |
| Rear wheels/stiffness, dynamic friction, elasticity factor | `config.tyreCompounds.PhysicsTyreCompound_F1_Intermediate.rearOverride.modelData.friction_limit_angle` | 16.37 |
| Speed Dreams' peak slip doesn't move with load | `config.tyreCompounds.PhysicsTyreCompound_F1_Intermediate.rearOverride.modelData.peakSlipLoadGain` | 0 |
| Rear wheels/stiffness, dynamic friction, elasticity factor | `config.tyreCompounds.PhysicsTyreCompound_F1_Intermediate.rearOverride.modelData.slip_ratio_limit` | 0.28185 |
| Front wheels/rim diameter, tire width, tire height-width ratio | `config.tyreCompounds.PhysicsTyreCompound_F1_Wet.front` | {"width":0.155,"radius":0.3681,"rimRadius":0.2286} |
| Rear wheels/rim diameter, tire width, tire height-width ratio | `config.tyreCompounds.PhysicsTyreCompound_F1_Wet.rear` | {"width":0.175,"radius":0.4141,"rimRadius":0.2286} |
| Wheels/mu × load factor (operating load, load factor min/max) | `config.tyreCompounds.PhysicsTyreCompound_F1_Wet.modelData.dyCurve` | [13 points] |
| Wheels/mu × load factor (the same both ways in Speed Dreams) | `config.tyreCompounds.PhysicsTyreCompound_F1_Wet.modelData.dxCurve` | [13 points] |
| Front wheels/stiffness, dynamic friction, elasticity factor (the magic formula's peak) | `config.tyreCompounds.PhysicsTyreCompound_F1_Wet.modelData.friction_limit_angle` | 15.697 |
| Front wheels/stiffness, dynamic friction, elasticity factor (the same peak slip both ways) | `config.tyreCompounds.PhysicsTyreCompound_F1_Wet.modelData.slip_ratio_limit` | 0.27055 |
| the same peak slip both ways | `config.tyreCompounds.PhysicsTyreCompound_F1_Wet.modelData.longStiffnessMult` | 1.0387 |
| Speed Dreams' peak slip doesn't move with load | `config.tyreCompounds.PhysicsTyreCompound_F1_Wet.modelData.peakSlipLoadGain` | 0 |
| Front wheels/dynamic friction | `config.tyreCompounds.PhysicsTyreCompound_F1_Wet.modelData.use_slip_falloff` | true |
| Front wheels/dynamic friction (the sliding force over the peak) | `config.tyreCompounds.PhysicsTyreCompound_F1_Wet.modelData.falloff_level` | 0.74 |
| Front wheels/stiffness, dynamic friction, elasticity factor (the curve at twice the peak) | `config.tyreCompounds.PhysicsTyreCompound_F1_Wet.modelData.falloff_slope` | 0.45924 |
| Front wheels/stiffness (the slope at no slip) | `config.tyreCompounds.PhysicsTyreCompound_F1_Wet.modelData.curveFullness` | 0.59252 |
| Wheels/mu (rear) × load factor | `config.tyreCompounds.PhysicsTyreCompound_F1_Wet.rearOverride.modelData.dyCurve` | [13 points] |
| Wheels/mu (rear) × load factor | `config.tyreCompounds.PhysicsTyreCompound_F1_Wet.rearOverride.modelData.dxCurve` | [13 points] |
| Rear wheels/stiffness, dynamic friction, elasticity factor | `config.tyreCompounds.PhysicsTyreCompound_F1_Wet.rearOverride.modelData.friction_limit_angle` | 16.37 |
| Speed Dreams' peak slip doesn't move with load | `config.tyreCompounds.PhysicsTyreCompound_F1_Wet.rearOverride.modelData.peakSlipLoadGain` | 0 |
| Rear wheels/stiffness, dynamic friction, elasticity factor | `config.tyreCompounds.PhysicsTyreCompound_F1_Wet.rearOverride.modelData.slip_ratio_limit` | 0.28185 |
| Front suspensions/spring × bellcrank² (Speed Dreams' N/m) | `config.suspensions.front.springs.wheel_rate` | 43000 |
| Front suspensions (no helper spring) | `config.suspensions.front.springs.helper_rate` | 0 |
| Front Anti-Roll Bar/spring × the suspension's bellcrank | `config.suspensions.front.arb` | 37000 |
| Front wheels/camber | `config.suspensions.front.staticCamber` | 1 |
| Front wheels/ride height − Front suspensions/packers | `config.suspensions.front.bumpStop.range` | 0.12 |
| Front wheels/ride height (the base's second stop as far beyond) | `config.suspensions.front.bumpStop.hardStop.range` | 0.135 |
| Front suspensions/suspension course − ride height | `config.suspensions.front.droopTravel` | 0.08 |
| Front suspensions/slow & fast bump & rebound × bellcrank² | `config.suspensions.dampers_controller.front.base` | {"slow_bump":3200,"slow_rebound":6400,"fast_bump":3200,"fast_rebound":6400} |
| Front suspensions/bump limit velocity ÷ bellcrank | `config.suspensions.dampers_controller.front.fastThresholdMs` | 0.1 |
| Front suspensions/rebound limit velocity ÷ bellcrank | `config.suspensions.dampers_controller.front.fastReboundThresholdMs` | 0.1 |
| (Speed Dreams' dampers are the corners' only: no heave damper) | `config.suspensions.dampers_controller.front.heave` | {"slow_bump":0,"slow_rebound":0,"fast_bump":0,"fast_rebound":0} |
| (Speed Dreams' dampers are the corners' only: no roll damper) | `config.suspensions.dampers_controller.front.roll` | {"slow_bump":0,"slow_rebound":0,"fast_bump":0,"fast_rebound":0} |
| (Speed Dreams' dampers are the corners' only: no pitch damper) | `config.suspensions.dampers_controller.front.pitch` | {"slow_bump":0,"slow_rebound":0,"fast_bump":0,"fast_rebound":0} |
| Rear suspensions/spring × bellcrank² (Speed Dreams' N/m) | `config.suspensions.rear.springs.wheel_rate` | 26000 |
| Rear suspensions (no helper spring) | `config.suspensions.rear.springs.helper_rate` | 0 |
| Rear Anti-Roll Bar/spring × the suspension's bellcrank | `config.suspensions.rear.arb` | 16000 |
| Rear wheels/camber | `config.suspensions.rear.staticCamber` | 0 |
| Rear wheels/ride height − Rear suspensions/packers | `config.suspensions.rear.bumpStop.range` | 0.12 |
| Rear wheels/ride height (the base's second stop as far beyond) | `config.suspensions.rear.bumpStop.hardStop.range` | 0.125 |
| Rear suspensions/suspension course − ride height | `config.suspensions.rear.droopTravel` | 0.08 |
| Rear suspensions/slow & fast bump & rebound × bellcrank² | `config.suspensions.dampers_controller.rear.base` | {"slow_bump":2200,"slow_rebound":4400,"fast_bump":2200,"fast_rebound":4400} |
| Rear suspensions/bump limit velocity ÷ bellcrank | `config.suspensions.dampers_controller.rear.fastThresholdMs` | 0.1 |
| Rear suspensions/rebound limit velocity ÷ bellcrank | `config.suspensions.dampers_controller.rear.fastReboundThresholdMs` | 0.1 |
| (Speed Dreams' dampers are the corners' only: no heave damper) | `config.suspensions.dampers_controller.rear.heave` | {"slow_bump":0,"slow_rebound":0,"fast_bump":0,"fast_rebound":0} |
| (Speed Dreams' dampers are the corners' only: no roll damper) | `config.suspensions.dampers_controller.rear.roll` | {"slow_bump":0,"slow_rebound":0,"fast_bump":0,"fast_rebound":0} |
| (Speed Dreams' dampers are the corners' only: no pitch damper) | `config.suspensions.dampers_controller.rear.pitch` | {"slow_bump":0,"slow_rebound":0,"fast_bump":0,"fast_rebound":0} |
| Front wheels/ride height | `config.aero.front_target_height` | 0.12 |
| Rear wheels/ride height | `config.aero.rear_target_height` | 0.12 |
| Car/GC height (the floor is the reference plane) | `config.aero.floorOffsetY` | -0.415 |
| Car/GC height (the plank moves with the floor) | `config.aero.plank.y` | -0.37 |
| Wheels/mu at the static loads (1.16 against the base's 1.86) | `padLateralMu` | 0.96353 |
| Wheels/mu at the static loads (the braking guide's grip) | `braking.lowG` | 1.0568 |

## Not carried

- Wheels/pressure, temperatures, hysteresis, wear, cooling factors: Speed Dreams' own heat and wear model; the base's tyre heat, wear and pressure model is kept
- Wheels/camber's grip term (1 + 0.05 sin(−18 × camber)): the base's camber model applies
- Brakes/inertia, Clutch/inertia, Drivetrain/inertia: unused or lost in simuv5
- Engine/turbo rpm, turbo factor, turbo lag, capacity, cylinders: unused by simuv5 (the sound's turbo only)
- Front & Rear Axle/roll center height: unused by simuv5 (its roll centre is the ground); the base's suspension geometry is kept
- Car/fuel tank, initial fuel: the base's fuel model and tank
- Features/enable abs, enable tcl, enable esp: the base's driver aids
