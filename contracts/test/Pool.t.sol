// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {PredictXPool} from "../src/PredictXPool.sol";

interface Vm {
    function warp(uint256) external;
    function prank(address) external;
    function deal(address, uint256) external;
    function expectRevert() external;
}

contract PoolTest {
    Vm constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    PredictXPool pool;
    address alice = address(101);
    address bob = address(102);

    function setUp() public {
        vm.warp(100);
        pool = new PredictXPool(address(this));
        pool.openRound(160, 220);
        vm.deal(alice, 5 ether);
        vm.deal(bob, 5 ether);
        vm.prank(alice);
        pool.commitPosition{value: 1 ether}(1, true);
    }

    function finish(uint128 price) internal {
        vm.warp(160);
        pool.lockRound(1, 100);
        vm.warp(220);
        pool.resolve(1, price);
    }

    function testFuzzPayout(uint64 seed) public {
        uint256 stake = 0.001 ether + uint256(seed) % 4 ether;
        vm.prank(bob);
        pool.commitPosition{value: stake}(1, false);
        finish(110);
        vm.prank(alice);
        pool.claimWinnings(1);
        uint256 total = 1 ether + stake;
        require(alice.balance == 4 ether + total - total * 3 / 100);
        require(pool.fees() == total * 3 / 100);
        vm.expectRevert();
        vm.prank(alice);
        pool.claimWinnings(1);
        vm.expectRevert();
        vm.prank(bob);
        pool.claimWinnings(1);
    }

    function testLockAndPermissions() public {
        vm.expectRevert();
        vm.prank(alice);
        pool.commitPosition{value: 1 ether}(1, false);
        vm.expectRevert();
        vm.prank(bob);
        pool.commitPosition{value: 1}(1, false);
        vm.warp(160);
        vm.expectRevert();
        vm.prank(bob);
        pool.commitPosition{value: 1 ether}(1, false);
        vm.expectRevert();
        vm.prank(bob);
        pool.lockRound(1, 100);
    }

    function checkRefund() internal {
        vm.prank(alice);
        pool.claimWinnings(1);
        require(alice.balance == 5 ether && pool.fees() == 0);
    }

    function testDraw() public {
        finish(100);
        checkRefund();
    }

    function testEmptyWinner() public {
        finish(99);
        checkRefund();
    }

    function testTimeout() public {
        vm.warp(1119);
        vm.expectRevert();
        pool.cancelExpired(1);
        vm.warp(1120);
        checkRefund();
    }
}
